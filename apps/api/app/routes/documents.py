import time
import uuid
from typing import Annotated
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.db import free_connection, get_session
from app.models import Chunk, Document, User
from app.ownership import is_mutable, is_visible, visibility_clause
from app.ratelimit import limiter, upload_limit
from app.schemas import (
    DocumentCreatedOut,
    DocumentDetailOut,
    DocumentOut,
    DocumentSearchOut,
    DocumentTextIn,
    DocumentUrlIn,
)
from app.services.ingest import (
    NOTE_MIME,
    WEB_MIME,
    document_kind,
    ingest_document,
    ingest_text,
    strip_overlaps,
    whole_sentences,
)
from app.tools import PageReadError, query_document_chunks, read_page

router = APIRouter()

MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # same reasoning as the chat input cap
MAX_PAGE_CHARS = 200_000  # the longest text a web page may add to the library
# Only the routes below may store these: an uploaded file claiming one of them
# would show up as a note or a web page.
_RESERVED_MIMES = {NOTE_MIME, WEB_MIME}


def _document_out(document: Document, chunk_count: int) -> dict:
    return {
        "id": document.id,
        "filename": document.filename,
        "size_bytes": document.size_bytes,
        "status": document.status,
        "created_at": document.created_at,
        "chunk_count": chunk_count,
        "kind": document_kind(document.filename, document.mime),
    }


def _created_out(document: Document, chunk_count: int) -> dict:
    return {**_document_out(document, chunk_count), "chunks": chunk_count}


@router.post("", status_code=201, response_model=DocumentCreatedOut)
@limiter.limit(upload_limit)
async def upload_document(
    request: Request,
    file: UploadFile,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=422, detail="Empty file")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File too large (max 5 MB)")
    mime = file.content_type or "application/octet-stream"
    try:
        document, chunk_count = await ingest_document(
            session,
            filename=file.filename or "unnamed",
            mime="text/plain" if mime in _RESERVED_MIMES else mime,
            data=data,
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _created_out(document, chunk_count)


@router.post("/text", status_code=201, response_model=DocumentCreatedOut)
@limiter.limit(upload_limit)
async def add_text_document(
    request: Request,
    payload: DocumentTextIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    """A note typed or pasted by the visitor (also "Save to Documents")."""
    try:
        document, chunk_count = await ingest_text(
            session,
            payload.text,
            filename=payload.title.strip() or "Untitled note",
            mime=NOTE_MIME,
            size_bytes=len(payload.text.encode()),
            user_id=user.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _created_out(document, chunk_count)


def _unreadable_page_detail(exc: PageReadError) -> str:
    if str(exc).startswith("Blocked"):
        return "That address cannot be read: internal addresses are blocked."
    if str(exc) == "Invalid URL":
        return "That does not look like a web address. It must start with http:// or https://."
    return str(exc)  # already plain English, never an internal error text


@router.post("/url", status_code=201, response_model=DocumentCreatedOut)
@limiter.limit(upload_limit)
async def add_web_document(
    request: Request,
    payload: DocumentUrlIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    """Read a public web page with the same protected reader the agents use
    (internal addresses and redirects to them are refused) and store its text."""
    url = payload.url.strip()
    await free_connection(session)
    try:
        title, text = await read_page(url, MAX_PAGE_CHARS)
        domain = (urlparse(url).hostname or url).removeprefix("www.")
        document, chunk_count = await ingest_text(
            session,
            text,
            filename=(title or domain)[:120],
            mime=WEB_MIME,
            size_bytes=len(text.encode()),
            user_id=user.id,
        )
    except PageReadError as exc:
        raise HTTPException(status_code=422, detail=_unreadable_page_detail(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="That page has no text to read.") from exc
    return _created_out(document, chunk_count)


@router.get("", response_model=list[DocumentOut])
async def list_documents(
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible = visibility_clause(Document, user)
    total = (
        await session.execute(select(func.count()).select_from(Document).where(visible))
    ).scalar_one()
    rows = (
        await session.execute(
            select(Document, func.count(Chunk.id))
            .outerjoin(Chunk, Chunk.document_id == Document.id)
            .where(visible)
            .group_by(Document.id)
            .order_by(Document.created_at.desc(), Document.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    response.headers["X-Total-Count"] = str(total)
    return [_document_out(document, chunk_count) for document, chunk_count in rows]


@router.get("/{document_id}", response_model=DocumentDetailOut)
async def get_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    document = await session.get(Document, document_id)
    if document is None or not is_visible(document, user):
        raise HTTPException(status_code=404, detail="Document not found")
    chunks = (
        await session.execute(
            select(Chunk.ordinal, Chunk.text)
            .where(Chunk.document_id == document.id)
            .order_by(Chunk.ordinal)
        )
    ).all()
    texts = whole_sentences(strip_overlaps([text for _ordinal, text in chunks]))
    return {
        **_document_out(document, len(chunks)),
        "passages": [
            {"ordinal": ordinal, "text": text}
            for (ordinal, _original), text in zip(chunks, texts)
        ],
    }


class DocumentSearch(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    k: int = Field(default=5, ge=1, le=10)
    document_id: uuid.UUID | None = None  # only look inside this document


@router.post("/search", response_model=DocumentSearchOut)
@limiter.limit(upload_limit)
async def search_documents_route(
    request: Request,
    payload: DocumentSearch,
    user: User = Depends(current_user),
) -> dict:
    """Exactly what an agent's search_documents tool call would get for this
    query: same ownership scope and relevance filter (shared query code)."""
    started = time.monotonic()
    rows, _any = await query_document_chunks(
        payload.query, payload.k, user.id, payload.document_id
    )
    results = [
        {
            "document_id": str(document_id),
            "filename": filename,
            "chunk_index": ordinal,
            "ordinal": ordinal,
            "text": text[:400],
            "score": round(min(1.0, max(0.0, 1 - dist)), 3),
        }
        for text, ordinal, filename, dist, document_id in rows
    ]
    results.sort(key=lambda r: r["score"], reverse=True)
    return {"results": results, "took_ms": round((time.monotonic() - started) * 1000)}


@router.delete("/{document_id}", status_code=204)
async def delete_document(
    document_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> Response:
    document = await session.get(Document, document_id)
    if document is None or not is_visible(document, user) or not is_mutable(document, user):
        raise HTTPException(status_code=404, detail="Document not found")
    await session.delete(document)
    await session.commit()
    return Response(status_code=204)
