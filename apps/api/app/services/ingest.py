"""Document ingestion: extract text, chunk, embed locally, store in pgvector.

Embeddings run on-CPU via fastembed (ARCHITECTURE.md ADR-008) — no API cost,
no data leaves the machine. The model (~130MB) downloads once on first use.
"""

import asyncio
import io
import logging
import re
import uuid

from fastembed import TextEmbedding
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Chunk, Document

logger = logging.getLogger(__name__)

EMBED_MODEL = "BAAI/bge-small-en-v1.5"
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150

_embedder: TextEmbedding | None = None


def _get_embedder() -> TextEmbedding:
    global _embedder
    if _embedder is None:
        logger.info("loading embedding model %s (first run downloads ~130MB)", EMBED_MODEL)
        _embedder = TextEmbedding(model_name=EMBED_MODEL)
    return _embedder


def extract_text(filename: str, data: bytes) -> str:
    if filename.lower().endswith(".pdf"):
        from pypdf import PdfReader

        try:
            reader = PdfReader(io.BytesIO(data))
            return "\n\n".join((page.extract_text() or "") for page in reader.pages)
        except Exception as exc:
            # A cut-off, locked or fake PDF can fail in many ways inside the
            # parser. For the person who added it, it is always the same thing.
            raise ValueError(
                "This PDF could not be read. It may be damaged or locked with a password."
            ) from exc
    return data.decode("utf-8", errors="replace")


# Where a passage may end, best first: after a paragraph, a line, a sentence, a word.
_STOPS = ("\n\n", "\n", ". ", "! ", "? ", " ")
# A shared stretch shorter than this is too short to be worth a clean word start.
_MIN_SHARED = 20


def _passage_end(text: str, start: int, size: int) -> int:
    """A natural stop in the second half of the window, or the full window."""
    end = start + size
    if end >= len(text):
        return len(text)
    for stop in _STOPS:
        at = text.rfind(stop, start + size // 2, end)
        if at != -1:
            return at + len(stop)
    return end


def _next_start(text: str, end: int, overlap: int) -> int:
    """A little before the last passage ended, moved on to the start of a word."""
    start = end - overlap
    for i in range(start, end - _MIN_SHARED):
        if i > 0 and text[i - 1].isspace() and not text[i].isspace():
            return i
    return start


def chunk_text(text: str, size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Overlapping windows of at most `size` characters that begin at a word and
    end at a paragraph, a sentence or a word, so neither an agent nor a reader
    gets half a word at the edge of a passage."""
    text = text.strip()
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = _passage_end(text, start, size)
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(_next_start(text, end, overlap), start + 1)
    return chunks


def embed_texts(texts: list[str]) -> list[list[float]]:
    return [vector.tolist() for vector in _get_embedder().embed(texts)]


# Documents that are not uploaded files say so in their stored mime type
# (no extra column needed): the kind shown on the page comes from it.
WEB_MIME = "text/x-web"
NOTE_MIME = "text/x-note"
_STORED_KINDS = {WEB_MIME: "web", NOTE_MIME: "note"}


def document_kind(filename: str, mime: str) -> str:
    """`pdf`, `text`, `web` or `note`, from what is stored for the document."""
    if mime in _STORED_KINDS:
        return _STORED_KINDS[mime]
    if filename.lower().endswith(".pdf") or mime == "application/pdf":
        return "pdf"
    return "text"


# Min length of a repeated stretch that counts as the chunk overlap (not chance).
_MIN_OVERLAP = 10


def strip_overlaps(passages: list[str], max_overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Each passage without the start it repeats from the passage before it.

    chunk_text() makes neighbours share CHUNK_OVERLAP characters, so a reader
    that just stacked them would show those lines twice. The stored chunks stay
    as they are; this works on a copy. Joining the result gives the text back
    (`"".join(...)`), and a passage that shares nothing with the one before it
    stays whole."""
    stripped: list[str] = []
    for i, passage in enumerate(passages):
        previous = passages[i - 1] if i else ""
        longest = min(len(previous), len(passage) - 1, max_overlap)
        shared = next(
            (k for k in range(longest, _MIN_OVERLAP - 1, -1) if previous.endswith(passage[:k])), 0
        )
        stripped.append(passage[shared:])
    return stripped


# The first end of a sentence or a line inside a passage.
_FIRST_END = re.compile(r"[.!?](?=\s)|\n")
_MAX_MOVED = 300


def whole_sentences(passages: list[str]) -> list[str]:
    """The same text with every cut moved to the end of the sentence it falls in.

    Documents stored before chunk_text() looked for natural stops are cut in
    the middle of a word. This is for reading only: the rest of a cut sentence
    moves to the passage where it began, and joining the result still gives
    the text back."""
    tidy: list[str] = []
    for passage in passages:
        cut_open = bool(tidy) and tidy[-1][-1:].strip() != "" and tidy[-1][-1] not in ".!?:"
        if cut_open and not passage.startswith("\n"):
            stop = _FIRST_END.search(passage, 0, _MAX_MOVED)
            if stop and stop.end() < len(passage):
                tidy[-1] += passage[: stop.end()]
                passage = passage[stop.end() :]
        tidy.append(passage)
    return tidy


async def ingest_text(
    session: AsyncSession,
    text: str,
    *,
    filename: str,
    mime: str,
    size_bytes: int,
    user_id: uuid.UUID | None = None,
) -> tuple[Document, int]:
    """Chunk, embed and store already-extracted text as one document."""
    pieces = chunk_text(text.replace("\x00", ""))  # Postgres text cannot hold NUL
    if not pieces:
        raise ValueError("There is no text in this file that we can read.")
    # CPU-bound embedding runs off the event loop so requests keep flowing.
    vectors = await asyncio.to_thread(embed_texts, pieces)

    document = Document(
        filename=filename, mime=mime, size_bytes=size_bytes, status="ready", user_id=user_id
    )
    session.add(document)
    await session.flush()  # assigns document.id
    for i, (piece, vector) in enumerate(zip(pieces, vectors)):
        session.add(Chunk(document_id=document.id, ordinal=i, text=piece, embedding=vector))
    await session.commit()
    await session.refresh(document)
    return document, len(pieces)


async def ingest_document(
    session: AsyncSession,
    filename: str,
    mime: str,
    data: bytes,
    user_id: uuid.UUID | None = None,
) -> tuple[Document, int]:
    return await ingest_text(
        session,
        extract_text(filename, data),
        filename=filename,
        mime=mime,
        size_bytes=len(data),
        user_id=user_id,
    )
