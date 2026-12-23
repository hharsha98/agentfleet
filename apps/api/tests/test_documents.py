"""Document library routes: kind and passage counts, the reader's passages,
notes, web pages (through the protected page reader), and per-document search.

Embeddings are faked (same fixed vector as test_fleet_api_additions.py) so the
~130 MB model is never loaded; the protected reader runs for real against
literal internal addresses and against a mock transport for redirects.
"""

import uuid

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app import tools
from app.db import SessionLocal, engine
from app.main import app
from app.models import EMBEDDING_DIM, Chunk, Document, User
from app.services.ingest import chunk_text, document_kind, strip_overlaps
from tests.conftest import DEFAULT_TEST_EMAIL

_VECTOR = [0.1] * EMBEDDING_DIM
DOCS = "/api/v1/documents"


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


@pytest.fixture(autouse=True)
def _fake_embeddings(monkeypatch) -> None:
    monkeypatch.setattr("app.services.ingest.embed_texts", lambda texts: [_VECTOR for _ in texts])


async def _user_id(email: str) -> uuid.UUID:
    async with SessionLocal() as session:
        user = (await session.execute(User.__table__.select().where(User.email == email))).first()
        if user:
            return user.id
        row = User(email=email)
        session.add(row)
        await session.commit()
        await session.refresh(row)
        return row.id


async def _make_doc(
    filename: str,
    mime: str,
    user_id: uuid.UUID | None,
    texts: list[str],
    embedding: list[float] = _VECTOR,
) -> str:
    async with SessionLocal() as session:
        doc = Document(filename=filename, mime=mime, user_id=user_id)
        session.add(doc)
        await session.flush()
        for i, text in enumerate(texts):
            session.add(Chunk(document_id=doc.id, ordinal=i, text=text, embedding=embedding))
        await session.commit()
        return str(doc.id)


LONG_TEXT = "\n\n".join(
    f"Paragraph {i}: the coffee shop opens at seven, and the first batch of beans is ground "
    f"before the doors open so that nothing waits. Milk is steamed to sixty five degrees."
    for i in range(30)
)


# ---------------------------------------------------------------- pure helpers


def test_passages_without_overlap_join_back_to_the_text() -> None:
    pieces = chunk_text(LONG_TEXT)
    assert len(pieces) > 2 and pieces[0][-150:].strip() in pieces[1]  # they do overlap
    stripped = strip_overlaps(pieces)
    assert "".join(stripped) == LONG_TEXT.strip()
    assert all(len(b) < len(a) for a, b in zip(pieces[1:], stripped[1:]))
    assert stripped[0] == pieces[0]


def test_passages_that_share_nothing_stay_whole() -> None:
    assert strip_overlaps(["first passage here", "second one, unrelated"]) == [
        "first passage here",
        "second one, unrelated",
    ]
    assert strip_overlaps([]) == []
    assert strip_overlaps(["only"]) == ["only"]


def test_whitespace_cut_by_chunking_does_not_break_the_overlap_match() -> None:
    text = ("word " * 40 + "\n\n") * 12  # chunk edges land on spaces and blank lines
    assert "".join(strip_overlaps(chunk_text(text, size=200, overlap=50), max_overlap=50)) == (
        text.strip()
    )


def test_document_kind_comes_from_what_is_stored() -> None:
    assert document_kind("report.PDF", "application/octet-stream") == "pdf"
    assert document_kind("x", "application/pdf") == "pdf"
    assert document_kind("notes.md", "text/markdown") == "text"
    assert document_kind("Title", "text/x-note") == "note"
    assert document_kind("Page", "text/x-web") == "web"


# ---------------------------------------------------------------- routes


async def test_upload_answers_with_kind_and_chunk_count_and_list_agrees() -> None:
    await engine.dispose()
    async with _client() as client:
        res = await client.post(
            DOCS, files={"file": ("handbook.txt", LONG_TEXT.encode(), "text/plain")}
        )
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["kind"] == "text" and body["filename"] == "handbook.txt"
        assert body["chunk_count"] == body["chunks"] > 2 and body["status"] == "ready"

        rows = (await client.get(DOCS)).json()
        row = next(r for r in rows if r["id"] == body["id"])
        assert row["chunk_count"] == body["chunk_count"] and row["kind"] == "text"
        assert set(row) == {"id", "filename", "size_bytes", "status", "created_at", "chunk_count", "kind"}


@pytest.mark.parametrize("data", [b"%PDF-1.4 cut off", b"not a pdf at all", b"\x00\x01\x02"])
async def test_a_broken_pdf_is_refused_in_plain_words(data: bytes) -> None:
    await engine.dispose()
    async with _client() as c:
        before = len((await c.get(DOCS)).json())
        res = await c.post(DOCS, files={"file": ("report.pdf", data, "application/pdf")})
        assert res.status_code == 422
        assert res.json()["detail"].startswith("This PDF could not be read.")
        assert len((await c.get(DOCS)).json()) == before


def _healthy_pdf(pages: list[str]) -> bytes:
    """A small real PDF with one line of text per page.

    Its font carries a character map (/ToUnicode), like the fonts in most real
    files: here the byte for "~" stands for "\u00fc"."""
    cmap = (
        b"begincmap 1 begincodespacerange <00> <FF> endcodespacerange\n"
        b"1 beginbfchar\n<7E> <00FC>\nendbfchar endcmap"
    )
    kids = " ".join(f"{5 + 2 * i} 0 R" for i in range(len(pages)))
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Kids [{kids}] /Count {len(pages)} >>".encode(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica"
        b" /Encoding /WinAnsiEncoding /ToUnicode 4 0 R >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(cmap), cmap),
    ]
    for i, text in enumerate(pages):
        content = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {6 + 2 * i} 0 R"
            " /Resources << /Font << /F1 3 0 R >> >> >>".encode()
        )
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content))
    out, offsets = b"%PDF-1.4\n", []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    table = b"".join(b"%010d 00000 n \n" % at for at in offsets)
    return out + (
        b"xref\n0 %d\n0000000000 65535 f \n%strailer\n<< /Size %d /Root 1 0 R >>\n"
        b"startxref\n%d\n%%%%EOF" % (len(objects) + 1, table, len(objects) + 1, len(out))
    )


async def test_a_healthy_pdf_is_read_page_by_page() -> None:
    await engine.dispose()
    data = _healthy_pdf(["The ferry leaves at nine.", "Fresh bread for M~nster on Tuesdays."])
    async with _client() as c:
        res = await c.post(DOCS, files={"file": ("harbour.pdf", data, "application/pdf")})
        assert res.status_code == 201 and res.json()["kind"] == "pdf"
        body = (await c.get(f"{DOCS}/{res.json()['id']}")).json()
    text = "".join(p["text"] for p in body["passages"])
    assert text == "The ferry leaves at nine.\n\nFresh bread for M\u00fcnster on Tuesdays."


async def test_an_upload_cannot_pretend_to_be_a_note_or_a_web_page() -> None:
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS, files={"file": ("a.txt", b"hello there", "text/x-web")})
        assert res.status_code == 201 and res.json()["kind"] == "text"


async def test_list_counts_passages_per_document_and_keeps_empty_ones() -> None:
    await engine.dispose()
    me = await _user_id(DEFAULT_TEST_EMAIL)
    three = await _make_doc("three.pdf", "application/pdf", me, ["a", "b", "c"])
    none = await _make_doc("none.txt", "text/plain", me, [])
    async with _client() as client:
        rows = {r["id"]: r for r in (await client.get(DOCS)).json()}
        assert (rows[three]["chunk_count"], rows[three]["kind"]) == (3, "pdf")
        assert rows[none]["chunk_count"] == 0


async def test_note_route_stores_a_note_and_checks_its_input() -> None:
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS + "/text", json={"title": " Team lunch ", "text": LONG_TEXT})
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["kind"] == "note" and body["filename"] == "Team lunch"
        assert body["chunks"] == body["chunk_count"] > 1

        for bad in (
            {"title": "", "text": "x"},
            {"title": "x" * 121, "text": "x"},
            {"title": "ok", "text": ""},
            {"title": "ok", "text": "x" * 200_001},
        ):
            assert (await client.post(DOCS + "/text", json=bad)).status_code == 422
        # nothing but spaces: nothing to read
        blank = await client.post(DOCS + "/text", json={"title": "ok", "text": "   \n "})
        assert blank.status_code == 422


async def test_detail_returns_passages_without_repeated_text() -> None:
    await engine.dispose()
    async with _client() as client:
        made = (await client.post(DOCS + "/text", json={"title": "Handbook", "text": LONG_TEXT})).json()
        res = await client.get(f"{DOCS}/{made['id']}")
        assert res.status_code == 200, res.text
        detail = res.json()
        assert detail["kind"] == "note" and detail["chunk_count"] == len(detail["passages"])
        assert [p["ordinal"] for p in detail["passages"]] == list(range(len(detail["passages"])))
        assert "".join(p["text"] for p in detail["passages"]) == LONG_TEXT.strip()

        # the stored chunks are untouched: search still sees the full 1000 character window
        async with SessionLocal() as session:
            stored = (
                (await session.execute(Chunk.__table__.select().where(Chunk.document_id == uuid.UUID(made["id"]))))
                .all()
            )
        assert max(len(row.text) for row in stored) > max(len(p["text"]) for p in detail["passages"][1:])


async def test_detail_of_another_users_or_a_missing_document_is_404() -> None:
    await engine.dispose()
    other = await _user_id("someone-else@agentfleet.test")
    theirs = await _make_doc("theirs.txt", "text/plain", other, ["Secret of another tenant."])
    shared = await _make_doc("legacy.txt", "text/plain", None, ["Visible to everyone."])
    async with _client() as client:
        assert (await client.get(f"{DOCS}/{theirs}")).status_code == 404
        assert (await client.get(f"{DOCS}/{uuid.uuid4()}")).status_code == 404
        assert (await client.get(f"{DOCS}/not-a-uuid")).status_code == 422
        legacy = await client.get(f"{DOCS}/{shared}")
        assert legacy.status_code == 200 and legacy.json()["passages"][0]["text"] == "Visible to everyone."


def _vector_at(score: float) -> list[float]:
    """A vector whose meaning score against `_vector_at(1.0)` is exactly `score`."""
    return [score, (1 - score**2) ** 0.5] + [0.0] * (EMBEDDING_DIM - 2)


def _question_vectors(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.services.ingest.embed_texts", lambda texts: [_vector_at(1.0) for _ in texts]
    )


async def test_a_short_note_that_answers_the_question_is_found(monkeypatch) -> None:
    """0.589 is what the real model gives this very question and note: under the
    limit of 0.6 on meaning alone. The words they share lift the note over it;
    a note just as close in meaning that shares no word stays out."""
    await engine.dispose()
    _question_vectors(monkeypatch)
    me = await _user_id(DEFAULT_TEST_EMAIL)
    close = _vector_at(0.589)
    await _make_doc("ferry", "text/x-note", me, ["The harbour ferry leaves at nine."], close)
    await _make_doc("bins", "text/x-note", me, ["Paper goes out on Monday evening."], close)
    async with _client() as client:
        res = await client.post(DOCS + "/search", json={"query": "When does the ferry leave?"})
    assert [(r["filename"], r["score"]) for r in res.json()["results"]] == [("ferry", 0.689)]


async def test_shared_words_decide_between_two_passages_that_are_as_close(monkeypatch) -> None:
    await engine.dispose()
    _question_vectors(monkeypatch)
    me = await _user_id(DEFAULT_TEST_EMAIL)
    await _make_doc("bus", "text/x-note", me, ["The bus stops here every hour."], _vector_at(0.66))
    await _make_doc("ferry", "text/x-note", me, ["The ferry leaves at nine."], _vector_at(0.64))
    async with _client() as client:
        one = await client.post(
            DOCS + "/search", json={"query": "When does the ferry leave?", "k": 1}
        )
    assert [r["filename"] for r in one.json()["results"]] == ["ferry"]


async def test_search_can_be_limited_to_one_document_and_has_ordinals() -> None:
    await engine.dispose()
    me = await _user_id(DEFAULT_TEST_EMAIL)
    other = await _user_id("someone-else@agentfleet.test")
    first = await _make_doc("first.txt", "text/plain", me, ["Refunds take five days.", "Second chunk."])
    await _make_doc("second.txt", "text/plain", me, ["Refunds are paid back to the card."])
    theirs = await _make_doc("theirs.txt", "text/plain", other, ["Refunds of another tenant."])
    async with _client() as client:
        everything = (await client.post(DOCS + "/search", json={"query": "refunds", "k": 10})).json()
        assert {r["filename"] for r in everything["results"]} == {"first.txt", "second.txt"}

        only = (
            await client.post(DOCS + "/search", json={"query": "refunds", "k": 10, "document_id": first})
        ).json()
        assert {r["filename"] for r in only["results"]} == {"first.txt"}
        assert all(r["ordinal"] == r["chunk_index"] for r in only["results"])
        assert {r["ordinal"] for r in only["results"]} == {0, 1}

        # someone else's document id finds nothing, even by exact id
        leaked = await client.post(
            DOCS + "/search", json={"query": "refunds", "k": 10, "document_id": theirs}
        )
        assert leaked.status_code == 200 and leaked.json()["results"] == []


# ---------------------------------------------------------------- web pages


@pytest.mark.parametrize(
    "address",
    ["http://127.0.0.1:8300/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://localhost/"],
)
async def test_internal_addresses_are_refused_with_a_plain_message(address: str) -> None:
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS + "/url", json={"url": address})
    assert res.status_code == 422
    assert res.json()["detail"] == "That address cannot be read: internal addresses are blocked."


async def test_bad_addresses_are_422_and_nothing_is_stored() -> None:
    await engine.dispose()
    async with _client() as client:
        for url in ("ftp://example.com/x", "example.com", "file:///etc/passwd", "http://"):
            res = await client.post(DOCS + "/url", json={"url": url})
            assert res.status_code == 422, url
        assert (await client.post(DOCS + "/url", json={"url": ""})).status_code == 422
        assert (await client.get(DOCS)).json() == []


def _page_transport(monkeypatch, handler) -> None:
    """Route the reader's HTTP client through `handler` and treat `internal.test`
    as a private address and every other host as public."""
    real = httpx.AsyncClient

    def factory(*args, **kwargs):
        return real(*args, transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(tools.httpx, "AsyncClient", factory)
    monkeypatch.setattr(tools, "_resolves_to_private_ip", lambda host: host == "internal.test")


async def test_a_web_page_becomes_a_web_document_titled_by_the_page(monkeypatch) -> None:
    body = "<html><head><title> Bike &amp; Ride rules </title></head><body><p>" + (
        "Bikes may stay in the shed for one night. " * 60
    ) + "</p></body></html>"
    _page_transport(monkeypatch, lambda request: httpx.Response(200, text=body))
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS + "/url", json={"url": "https://public.test/rules"})
        assert res.status_code == 201, res.text
        made = res.json()
        assert made["kind"] == "web" and made["filename"] == "Bike & Ride rules"
        assert made["chunk_count"] >= 1
        assert (await client.get(f"{DOCS}/{made['id']}")).json()["kind"] == "web"


async def test_a_page_without_a_title_is_named_by_its_domain(monkeypatch) -> None:
    html = "<html><body><p>" + "Plain words on a page. " * 40 + "</p></body></html>"
    _page_transport(monkeypatch, lambda request: httpx.Response(200, text=html))
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS + "/url", json={"url": "https://www.public.test/x"})
        assert res.status_code == 201 and res.json()["filename"] == "public.test"


async def test_a_redirect_to_an_internal_address_is_refused(monkeypatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "public.test":
            return httpx.Response(302, headers={"location": "http://internal.test/secret"})
        return httpx.Response(200, text="<p>internal secret</p>")

    _page_transport(monkeypatch, handler)
    await engine.dispose()
    async with _client() as client:
        res = await client.post(DOCS + "/url", json={"url": "https://public.test/go"})
        assert res.status_code == 422
        assert res.json()["detail"] == "That address cannot be read: internal addresses are blocked."
        assert (await client.get(DOCS)).json() == []


async def test_unreadable_pages_give_a_plain_reason_never_an_internal_error(monkeypatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/missing":
            return httpx.Response(404)
        raise httpx.ConnectError("connect to 10.1.2.3:5432 refused (secret-host)")

    _page_transport(monkeypatch, handler)
    await engine.dispose()
    async with _client() as client:
        missing = await client.post(DOCS + "/url", json={"url": "https://public.test/missing"})
        assert missing.status_code == 422
        assert missing.json()["detail"] == "Could not read page: the site answered 404"
        down = await client.post(DOCS + "/url", json={"url": "https://public.test/down"})
        assert down.status_code == 422
        assert down.json()["detail"] == "Could not read page: the request failed"
        assert "secret-host" not in down.text and "10.1.2.3" not in down.text


async def test_the_reader_cuts_long_pages_at_the_cap_it_is_given(monkeypatch) -> None:
    html = "<html><body><p>" + "word " * 5000 + "</p></body></html>"
    _page_transport(monkeypatch, lambda request: httpx.Response(200, text=html))
    _title, short = await tools.read_page("https://public.test/", 4000)
    _title, long = await tools.read_page("https://public.test/", 200_000)
    assert len(short) == 4000 and len(long) > 20_000
    # the agents' tool keeps its prompt-sized cut and its text answers
    assert len(await tools.fetch_url("https://public.test/")) == 4000
    assert await tools.fetch_url("http://internal.test/") == "Blocked: refusing to fetch internal address"
    assert await tools.fetch_url("gopher://x") == "Invalid URL"
