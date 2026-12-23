"""Tool registry: python functions exposed to agents via OpenAI tool schemas.

Each entry pairs a spec (the JSON schema the model sees) with an async run()
(what actually executes). Agents opt in per tool via their `tools` column —
least privilege: an agent without "web_search" can never invoke it.
"""

import asyncio
import html
import ipaddress
import json
import re
import socket
import uuid
from datetime import date, datetime
from decimal import Decimal
from urllib.parse import parse_qs, quote, urlparse

import httpx
import trafilatura
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.config import get_settings
from app.database_url import prepare_database_url
from app.db import SessionLocal
from app.db import engine as _app_engine
from app.models import Chunk, Document
from app.ownership import visibility_clause_for_id

# ── web_search: pluggable provider with SearXNG fallback ────────────────────
#
# Whichever provider runs, the normalized return shape is always a JSON
# string encoding a list of {title, url, snippet} — nothing downstream (the
# prompt, the guardrail scanner, tests) needs to know which provider served
# a given call.

_SEARCH_TIMEOUT = 12.0


async def _search_tavily(query: str, k: int) -> list[dict]:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=_SEARCH_TIMEOUT) as client:
        res = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": settings.tavily_api_key,
                "query": query,
                "max_results": k,
                "search_depth": "basic",
            },
        )
        res.raise_for_status()
        results = res.json().get("results", [])[:k]
    return [
        {
            "title": r.get("title"),
            "url": r.get("url"),
            "snippet": (r.get("content") or "")[:300],
        }
        for r in results
    ]


async def _search_exa(query: str, k: int) -> list[dict]:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=_SEARCH_TIMEOUT) as client:
        res = await client.post(
            "https://api.exa.ai/search",
            headers={"x-api-key": settings.exa_api_key},
            json={
                "query": query,
                "numResults": k,
                "contents": {"text": {"maxCharacters": 300}},
            },
        )
        res.raise_for_status()
        results = res.json().get("results", [])[:k]
    return [
        {
            "title": r.get("title"),
            "url": r.get("url"),
            "snippet": (r.get("text") or "")[:300],
        }
        for r in results
    ]


_WIKI_USER_AGENT = "AgentFleet/1.0 (+https://github.com/hharsha98/agentfleet)"

_STOPWORDS = frozenset(
    """the and for with what which how who are best top most vs versus compare
    comparison difference between about does from into their them this that
    these those 2024 2025 2026 guide tutorial list""".split()
)


def _significant_words(query: str) -> list[str]:
    """Lowercase query words worth matching on (>=3 letters, no stopwords).

    Hyphenated terms count both whole and as separate parts.
    """
    words: list[str] = []
    for token in re.split(r"[^0-9a-zA-Z\-]+", query.lower()):
        token = token.strip("-")
        if not token:
            continue
        for w in [token, *token.split("-")] if "-" in token else [token]:
            if len(w) >= 3 and w not in _STOPWORDS and w not in words:
                words.append(w)
    return words


def _is_relevant(result: dict, words: list[str]) -> bool:
    if not words:
        return True
    haystack = " ".join(
        str(result.get(f) or "") for f in ("title", "snippet", "url")
    ).lower()
    hits = sum(1 for w in words if w in haystack)
    return hits >= min(2, len(words))


def _has_host(url: object) -> bool:
    if not isinstance(url, str):
        return False
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.hostname)


async def _search_searxng(query: str, k: int) -> list[dict]:
    """SearXNG results, cleaned: valid URLs only, deduped, on-topic only."""
    settings = get_settings()
    async with httpx.AsyncClient(timeout=_SEARCH_TIMEOUT) as client:
        res = await client.get(
            f"{settings.searxng_url}/search",
            params={"q": query, "format": "json"},
        )
        res.raise_for_status()
        raw = res.json().get("results", [])
    words = _significant_words(query)
    out: list[dict] = []
    seen: set[str] = set()
    for r in raw:
        url = r.get("url")
        if not _has_host(url) or url in seen:
            continue
        item = {
            "title": r.get("title"),
            "url": url,
            "snippet": (r.get("content") or "")[:300],
        }
        if not _is_relevant(item, words):
            continue
        seen.add(url)
        out.append(item)
        if len(out) >= k:
            break
    return out


def _strip_html(text: str) -> str:
    text = re.sub(r"<[^>]+>", "", text or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


async def _search_wikipedia(query: str, k: int) -> list[dict]:
    """English Wikipedia search; any error yields an empty list."""
    try:
        async with httpx.AsyncClient(timeout=_SEARCH_TIMEOUT) as client:
            res = await client.get(
                "https://en.wikipedia.org/w/api.php",
                params={
                    "action": "query",
                    "list": "search",
                    "srsearch": query,
                    "format": "json",
                    "srlimit": k,
                    "srprop": "snippet",
                },
                headers={"User-Agent": _WIKI_USER_AGENT},
            )
            res.raise_for_status()
            hits = res.json().get("query", {}).get("search", [])[:k]
        out = []
        for h in hits:
            title = h.get("title")
            if not title:
                continue
            slug = quote(title.replace(" ", "_"), safe="_()")
            out.append(
                {
                    "title": title,
                    "url": f"https://en.wikipedia.org/wiki/{slug}",
                    "snippet": _strip_html(h.get("snippet", ""))[:300],
                }
            )
        return out
    except Exception:
        return []


# provider name -> (search fn, Settings attr holding its API key)
_PROVIDERS = {
    "tavily": (_search_tavily, "tavily_api_key"),
    "exa": (_search_exa, "exa_api_key"),
}


async def _search_web_provider(query: str, k: int) -> list[dict]:
    """Configured provider first, SearXNG as fallback. Never raises."""
    settings = get_settings()
    provider = (settings.web_search_provider or "searxng").strip().lower()

    results: list[dict] = []
    if provider in _PROVIDERS:
        search_fn, key_attr = _PROVIDERS[provider]
        if getattr(settings, key_attr, ""):
            try:
                results = await search_fn(query, k)
            except Exception:
                results = []  # one provider failing never crashes the tool

    if not results:
        try:
            results = await _search_searxng(query, k)
        except Exception:
            results = []
    return results


async def web_search(query: str, max_results: int = 5) -> str:
    """Search the web, then add Wikipedia results after the web ones.

    Web results come from the configured provider (tavily/exa) with SearXNG
    as fallback; SearXNG output is cleaned and filtered for relevance.
    Wikipedia is always queried too, and only fills slots the relevant web
    results leave free. If nothing comes back we say so in plain text rather
    than returning an empty JSON array.
    """
    try:
        k = max(1, min(8, int(max_results)))
    except (TypeError, ValueError):
        k = 5

    web, wiki = await asyncio.gather(
        _search_web_provider(query, k),
        _search_wikipedia(query, k),
        return_exceptions=True,
    )
    merged: list[dict] = []
    seen: set[str] = set()
    for source in (web, wiki):
        if isinstance(source, BaseException):
            continue
        for r in source:
            url = r.get("url")
            if not url or url in seen or len(merged) >= k:
                continue
            seen.add(url)
            merged.append(r)

    if not merged:
        return "No results found."
    return json.dumps(merged, ensure_ascii=False)


NO_RELEVANT_PASSAGES = "No relevant passages found in the uploaded documents."


# Words that do not tell what a question is about (the documents page leaves out
# the same ones, see apps/web/components/knowledge/logic.ts), and simple endings
# to cut, so that "leave" and "leaves" count as the same word.
_FILLER_WORDS = frozenset(
    "the and for are was were what which who whom how why when where does did can could should "
    "would with that this from your you our has have had not but any all into about use using get "
    "gets its than then them they there".split()
)
_WORD_ENDINGS = ("ing", "es", "ed", "ly", "s", "d", "e")

# What a passage gains when every word of the question stands in it. The model
# alone puts short notes that answer an everyday question at 0.52-0.59, as low
# as unrelated text (up to 0.585), so no limit can tell them apart. Measured
# with bge-small-en-v1.5 on 54 questions with an answer and 26 without: with
# this bonus and the same limit of 0.6, missed answers fall from 11 to 6, the
# right passage comes first 48 times instead of 40, and still none of the 26
# gets a passage.
_SHARED_WORDS_BONUS = 0.1


def _word_root(word: str) -> str:
    for ending in _WORD_ENDINGS:
        if word.endswith(ending) and len(word) - len(ending) >= 3:
            return word[: -len(ending)]
    return word


def shared_word_share(query: str, text: str) -> float:
    """Share (0 to 1) of the question's own words that also stand in the text."""
    asked = {
        _word_root(w)
        for w in re.findall(r"[^\W_]+", query.lower())
        if len(w) >= 3 and w not in _FILLER_WORDS
    }
    found = {_word_root(w) for w in re.findall(r"[^\W_]+", text.lower())}
    return len(asked & found) / len(asked) if asked else 0.0


def filter_relevant_rows(rows: list, min_relevance: float) -> list:
    """Keep rows (text, ordinal, filename, cosine_distance) whose relevance
    (1 - distance) is at least `min_relevance`. Pure, so it is testable
    without embeddings."""
    return [r for r in rows if (1 - r[3]) >= min_relevance]


def describe_fetch_error(exc: BaseException) -> str:
    """Plain-English reason a page could not be read (no class names)."""
    if isinstance(exc, httpx.HTTPStatusError):
        return f"Could not read page: the site answered {exc.response.status_code}"
    if isinstance(exc, httpx.TimeoutException):
        return "Could not read page: the site did not answer in time"
    return "Could not read page: the request failed"


async def query_document_chunks(
    query: str,
    max_results: int,
    user_id: uuid.UUID | None,
    document_id: uuid.UUID | None = None,
) -> tuple[list, bool]:
    """Shared by the search_documents tool and POST /documents/search.

    Returns (rows, any_documents): rows are (text, ordinal, filename,
    distance, document_id) tuples that passed the relevance filter, best first;
    any_documents is False when no visible chunk exists at all. The distance is
    the cosine distance, made smaller by the words a passage shares with the
    question (see _SHARED_WORDS_BONUS).
    `document_id` limits the search to one document (still only if visible)."""
    # Lazy import: the embedding model only loads when a doc search happens.
    from app.services.ingest import embed_texts

    vector = (await asyncio.to_thread(embed_texts, [query]))[0]
    async with SessionLocal() as session:
        distance = Chunk.embedding.cosine_distance(vector)
        query_rows = (
            select(
                Chunk.text,
                Chunk.ordinal,
                Document.filename,
                distance.label("dist"),
                Document.id.label("document_id"),
            )
            .join(Document, Chunk.document_id == Document.id)
            .where(visibility_clause_for_id(Document, user_id))
            .order_by(distance)
            # More than asked for: shared words may lift a passage from further down.
            .limit(max_results * 4)
        )
        if document_id is not None:
            query_rows = query_rows.where(Document.id == document_id)
        rows = (await session.execute(query_rows)).all()
    if not rows:
        return [], False
    ranked = sorted(
        (
            (text, ordinal, filename, dist - _SHARED_WORDS_BONUS * shared_word_share(query, text), doc)
            for text, ordinal, filename, dist, doc in rows
        ),
        key=lambda row: row[3],
    )
    kept = filter_relevant_rows(ranked, get_settings().doc_search_min_relevance)
    return kept[:max_results], True


async def search_documents(
    query: str, max_results: int = 5, user_id: uuid.UUID | None = None
) -> str:
    """Semantic search over uploaded document chunks.

    `user_id` is the calling conversation's owner, threaded through from
    run_tool (see its three call sites: services/graph_runtime.py,
    services/chat.py, services/pydantic_runtime.py — all three load
    `conversation` and pass `conversation.user_id`). Without this filter,
    ANY agent's search_documents call could retrieve ANY user's uploaded
    document chunks — the cross-tenant leak this parameter fixes.

    Applies the exact same visibility rule every other resource-listing
    route uses (see app/ownership.py): a Document is visible if it's owned
    by `user_id` OR has no owner at all (user_id IS NULL — legacy/global
    data, preserved exactly as ownership.py already treats it elsewhere,
    not tightened here).

    `user_id=None` (no caller identity — a scheduled run, a webhook-
    triggered run, or the public API-key invoke path used by mcp/server.py,
    none of which have a logged-in user attached to their conversation)
    resolves to "only unowned documents are visible" via that same clause
    (see visibility_clause_for_id's docstring) — never another user's
    private uploads, and never silently unfiltered.
    """
    rows, any_documents = await query_document_chunks(query, max_results, user_id)
    if not any_documents:
        return "No documents have been uploaded yet."
    if not rows:
        return NO_RELEVANT_PASSAGES
    return json.dumps(
        [
            {
                "document": filename,
                "chunk": ordinal,
                "text": text[:400],
                "relevance": round(1 - dist, 3),
            }
            for text, ordinal, filename, dist, _document_id in rows
        ],
        ensure_ascii=False,
    )


# ── fetch_url: read a page's clean main text ─────────────────────────────────
#
# This is what makes citations trustworthy: web_search returns snippets,
# fetch_url lets the agent actually read the source before quoting it.

_FETCH_TIMEOUT = 15.0
_FETCH_MAX_BYTES = 2 * 1024 * 1024  # 2MB — guard against huge/streamed bodies
_FETCH_TRUNCATE_CHARS = 4000  # lean: free models have small daily token allowances
_FETCH_USER_AGENT = "Mozilla/5.0 (compatible; AgentFleetBot/1.0; +https://agentfleet.local)"


def _resolves_to_private_ip(host: str) -> bool:
    """True if ANY address `host` resolves to is private/loopback/link-local.

    Covers 127.0.0.0/8, 10/8, 172.16/12, 192.168/16, 169.254/16, ::1,
    fc00::/7, and other IANA special-purpose ranges via ipaddress's
    is_private/is_loopback/is_link_local/is_reserved/is_multicast.
    Raises socket.gaierror if `host` can't be resolved at all — that's a
    fetch failure, not necessarily a block, so callers handle it separately.
    """
    for info in socket.getaddrinfo(host, None):
        ip = ipaddress.ip_address(info[4][0])
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            return True
    return False


class _BlockedHost(Exception):
    """Internal signal: a request (initial or redirect hop) targets a private IP."""


async def _reject_private_redirects(request: httpx.Request) -> None:
    """httpx per-request hook: re-check every hop, including redirects.

    A pre-fetch check alone doesn't stop a public URL from 302-redirecting
    to an internal address — this hook re-validates each hop httpx actually
    sends, closing that bypass.
    """
    host = request.url.host
    try:
        blocked = await asyncio.to_thread(_resolves_to_private_ip, host)
    except socket.gaierror:
        return  # unresolvable host -> let the request fail naturally
    if blocked:
        raise _BlockedHost(host)


class PageReadError(Exception):
    """A page could not be read. The message is plain English and safe to show
    (it never carries internal details), and is what fetch_url returns."""


_TITLE_RE = re.compile(r"<title[^>]*>(.*?)</title>", re.IGNORECASE | re.DOTALL)


def _page_title(markup: str) -> str:
    match = _TITLE_RE.search(markup)
    return " ".join(html.unescape(match.group(1)).split()) if match else ""


async def read_page(url: str, max_chars: int) -> tuple[str, str]:
    """(title, main text cut at `max_chars`) of a public web page.

    The one protected reader: internal addresses are refused before the
    request and again on every redirect hop, the body is capped at 2 MB, and
    failures raise PageReadError with a plain message. fetch_url (a prompt-
    sized cut) and the documents route (a larger cut) both go through it."""
    if not (url.startswith("http://") or url.startswith("https://")):
        raise PageReadError("Invalid URL")

    host = urlparse(url).hostname
    if not host:
        raise PageReadError("Invalid URL")

    try:
        blocked = await asyncio.to_thread(_resolves_to_private_ip, host)
    except socket.gaierror:
        raise PageReadError("Could not read page: could not resolve host") from None
    if blocked:
        raise PageReadError("Blocked: refusing to fetch internal address")

    try:
        async with httpx.AsyncClient(
            timeout=_FETCH_TIMEOUT,
            follow_redirects=True,
            event_hooks={"request": [_reject_private_redirects]},
        ) as client:
            async with client.stream(
                "GET", url, headers={"User-Agent": _FETCH_USER_AGENT}
            ) as resp:
                resp.raise_for_status()
                chunks: list[bytes] = []
                size = 0
                async for chunk in resp.aiter_bytes():
                    size += len(chunk)
                    if size > _FETCH_MAX_BYTES:
                        break
                    chunks.append(chunk)
                markup = b"".join(chunks).decode(resp.encoding or "utf-8", errors="ignore")
    except _BlockedHost:
        raise PageReadError("Blocked: refusing to fetch internal address") from None
    except Exception as exc:
        raise PageReadError(describe_fetch_error(exc)) from None

    text = trafilatura.extract(markup, include_links=False, favor_recall=True)
    if not text:
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", markup)).strip()
    if not text:
        raise PageReadError("Could not read page: no extractable text")
    return _page_title(markup), text[:max_chars]


async def fetch_url(url: str) -> str:
    try:
        _title, text = await read_page(url, _FETCH_TRUNCATE_CHARS)
    except PageReadError as exc:
        return str(exc)
    return text


# ── sql_query: read-only, bounded SQL for the SQL Analytics agent ───────────
#
# Defense in depth: (1) validate the query text before it ever reaches the
# database — must start with SELECT/WITH, single statement only, no
# write/DDL keywords; (2) even a validated query only ever runs inside a
# Postgres READ ONLY transaction with a 5s statement timeout, so a bug in
# the validator still can't mutate data or hang the connection; (3) results
# are capped at 50 rows and connection details never leak into the tool's
# output, including on error.

_SQL_DENYLIST = re.compile(
    r"\b("
    r"insert|update|delete|drop|alter|create|truncate|grant|revoke|copy|"
    r"merge|into|call|do|vacuum|comment|reindex|refresh"
    r")\b",
    re.IGNORECASE,
)

_analytics_engine: AsyncEngine | None = None


def _get_analytics_engine() -> AsyncEngine:
    """Dedicated engine for ANALYTICS_DATABASE_URL if set, else the app's own."""
    global _analytics_engine
    settings = get_settings()
    if not settings.analytics_database_url:
        return _app_engine
    if _analytics_engine is None:
        # Separate analytics DSN: do not inherit the app's DATABASE_SCHEMA
        # (search_path=agentfleet) or DATABASE_SSL CERT_NONE flag.
        prepared = prepare_database_url(settings.analytics_database_url)
        _analytics_engine = create_async_engine(
            prepared.sqlalchemy_url,
            echo=False,
            connect_args=prepared.connect_args,
        )
    return _analytics_engine


def _json_safe(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


async def sql_query(query: str) -> str:
    q = query.strip()
    lowered = q.lower()

    if not (lowered.startswith("select") or lowered.startswith("with")):
        return "Refused: only SELECT/WITH (read-only) queries are allowed."

    # A single trailing semicolon is fine; anything past that is a second
    # statement (e.g. "SELECT 1; DELETE FROM ...") and gets refused.
    body = q[:-1] if q.endswith(";") else q
    if ";" in body:
        return "Refused: multiple statements are not allowed."

    if _SQL_DENYLIST.search(q):
        return "Refused: query contains a disallowed keyword."

    engine = _get_analytics_engine()
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            await conn.execute(text("SET LOCAL statement_timeout = '5s'"))
            result = await conn.execute(text(q))
            columns = list(result.keys())
            rows = result.fetchmany(50)
    except Exception as exc:
        # Short, generic reason only — never leak connection details/DSN.
        return f"Query error: {type(exc).__name__}"

    return json.dumps(
        {
            "columns": columns,
            "rows": [[_json_safe(v) for v in row] for row in rows],
            "row_count": len(rows),
            "truncated": len(rows) == 50,
        },
        ensure_ascii=False,
    )


# ── send_slack: post a short digest to the team Slack channel ───────────────
#
# Graceful degradation: with no SLACK_WEBHOOK_URL configured, the tool still
# "succeeds" from the agent's point of view — it returns a clear message
# showing what would have been sent, instead of erroring or crashing the
# turn. That lets agents like Competitor Monitor be built and evaluated
# before the user ever adds a Slack webhook.

_SLACK_TIMEOUT = 10.0


async def send_slack(message: str) -> str:
    settings = get_settings()
    if not settings.slack_webhook_url:
        return (
            "Slack is not configured (set SLACK_WEBHOOK_URL). Message that would "
            f"be sent:\n{message[:500]}"
        )
    try:
        async with httpx.AsyncClient(timeout=_SLACK_TIMEOUT) as client:
            res = await client.post(settings.slack_webhook_url, json={"text": message})
        if res.status_code == 200:
            return "Posted to Slack."
        return f"Slack post failed (status {res.status_code})"
    except Exception as exc:
        return f"Slack error: {type(exc).__name__}"


# ── push_to_crm: upsert a contact into HubSpot ───────────────────────────────
#
# Same graceful-degradation shape as send_slack: no HUBSPOT_ACCESS_TOKEN ->
# return what would have been upserted instead of failing the agent turn.

_CRM_TIMEOUT = 10.0


async def push_to_crm(contact_json: str) -> str:
    try:
        contact = json.loads(contact_json)
    except Exception:
        return "Invalid contact JSON"

    settings = get_settings()
    if not settings.hubspot_access_token:
        pretty = json.dumps(contact, indent=2, ensure_ascii=False)
        return (
            "CRM is not configured (set HUBSPOT_ACCESS_TOKEN). Contact that "
            f"would be upserted:\n{pretty}"
        )

    properties = {}
    if contact.get("email"):
        properties["email"] = contact["email"]
    if contact.get("name"):
        properties["firstname"] = contact["name"]
    if contact.get("company"):
        properties["company"] = contact["company"]
    notes_bits = [str(v) for k, v in (("notes", contact.get("notes")), ("next_steps", contact.get("next_steps"))) if v]
    if notes_bits:
        properties["hs_content_membership_notes"] = "\n".join(notes_bits)

    try:
        async with httpx.AsyncClient(timeout=_CRM_TIMEOUT) as client:
            res = await client.post(
                "https://api.hubapi.com/crm/v3/objects/contacts",
                headers={"Authorization": f"Bearer {settings.hubspot_access_token}"},
                json={"properties": properties},
            )
        if res.status_code in (200, 201):
            contact_id = res.json().get("id", "?")
            return f"Upserted contact to HubSpot (id {contact_id})"
        if res.status_code == 409:
            return "Contact already in CRM"
        return f"CRM post failed (status {res.status_code})"
    except Exception as exc:
        return f"CRM error: {type(exc).__name__}"


# ── YouTube: public results page + watch page, no API key ────────────────────
#
# YouTube's public pages embed their data as JSON inside <script> tags
# (`ytInitialData` on search results, `ytInitialPlayerResponse` on watch
# pages). We locate the assignment and let json.JSONDecoder.raw_decode read
# exactly one JSON value from there, instead of a fragile "up to </script>"
# regex. Captions are NOT exposed to servers, so transcripts are unavailable —
# the tool says so honestly rather than pretending.

_YT_TIMEOUT = 12.0
_YT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}
_YT_DESCRIPTION_CHARS = 1500
_YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_CHAPTER_RE = re.compile(r"^\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*[-–—:|]*\s*(.+)$")


def _extract_json_after(html: str, marker: str):
    """Decode the JSON value that follows `marker` (e.g. 'ytInitialData = ')."""
    decoder = json.JSONDecoder()
    pos = html.find(marker)
    while pos != -1:
        start = html.find("{", pos + len(marker) - 1)
        # the value must begin right after the marker (only spaces between)
        if start != -1 and not html[pos + len(marker) : start].strip():
            try:
                value, _ = decoder.raw_decode(html, start)
                return value
            except ValueError:
                pass
        pos = html.find(marker, pos + 1)
    return None


def _yt_is_consent_page(html: str, url: str = "") -> bool:
    return "consent.youtube.com" in url or (
        "consent.youtube.com" in html[:200000] and "ytInitialData" not in html
    )


def _yt_text(node) -> str:
    """Text of a YouTube text object: {"simpleText": ..} or {"runs": [{"text": ..}]}."""
    if not isinstance(node, dict):
        return ""
    if "simpleText" in node:
        return str(node["simpleText"])
    return "".join(str(r.get("text", "")) for r in node.get("runs", []) if isinstance(r, dict))


def _yt_find_video_renderers(node, out: list) -> None:
    """Depth-first walk collecting every `videoRenderer` object."""
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "videoRenderer" and isinstance(value, dict):
                out.append(value)
            else:
                _yt_find_video_renderers(value, out)
    elif isinstance(node, list):
        for item in node:
            _yt_find_video_renderers(item, out)


def _parse_youtube_results(html: str, max_results: int) -> list[dict]:
    data = _extract_json_after(html, "ytInitialData = ")
    if data is None:
        return []
    renderers: list[dict] = []
    _yt_find_video_renderers(data, renderers)
    videos: list[dict] = []
    seen: set[str] = set()
    for r in renderers:
        video_id = r.get("videoId")
        endpoint = r.get("navigationEndpoint") or {}
        if (
            not isinstance(video_id, str)
            or not _YT_ID_RE.match(video_id)
            or video_id in seen
            or "reelWatchEndpoint" in endpoint  # a Short
        ):
            continue
        seen.add(video_id)
        snippets = r.get("detailedMetadataSnippets") or []
        snippet = _yt_text(snippets[0].get("snippetText")) if snippets else ""
        videos.append(
            {
                "title": _yt_text(r.get("title")),
                "channel": _yt_text(r.get("ownerText")),
                "views": _yt_text(r.get("viewCountText")),
                "length": _yt_text(r.get("lengthText")),
                "published": _yt_text(r.get("publishedTimeText")),
                "url": f"https://www.youtube.com/watch?v={video_id}",
                "snippet": " ".join(snippet.split())[:200],
            }
        )
        if len(videos) >= max_results:
            break
    return videos


async def _yt_get(url: str, params: dict | None = None) -> httpx.Response:
    async with httpx.AsyncClient(
        timeout=_YT_TIMEOUT, follow_redirects=True, headers=_YT_HEADERS
    ) as client:
        return await client.get(url, params=params)


_YT_FILLER = frozenset(
    "tutorial tutorials best top learn video videos youtube course guide explained for beginners".split()
)
_YT_YEAR_RE = re.compile(r"^(19|20)\d\d$")
_YT_RETRY_DELAY = 0.7


def _simplify_youtube_query(query: str) -> str | None:
    """Drop years and filler words; None if that empties or does not change the query."""
    words = query.split()
    kept = [w for w in words if not _YT_YEAR_RE.match(w) and w.lower() not in _YT_FILLER]
    if not kept or len(kept) == len(words):
        return None
    return " ".join(kept)


async def _yt_search_once(query: str, max_results: int) -> tuple[list[dict], str | None]:
    """One fetch+parse. Returns (videos, problem); problem is a user-facing message or None."""
    try:
        res = await _yt_get("https://www.youtube.com/results", {"search_query": query})
    except Exception as exc:
        return [], f"YouTube search failed: {type(exc).__name__}"
    html = res.text
    if _yt_is_consent_page(html, str(res.url)):
        return [], (
            "YouTube showed a consent page instead of results, so no videos could be read. "
            "Try web_search instead."
        )
    return _parse_youtube_results(html, max_results), None


async def youtube_search(query: str, max_results: int = 6) -> str:
    query = (query or "").strip()
    if not query:
        return "Please give a search query."
    try:
        max_results = max(1, min(int(max_results), 10))
    except (TypeError, ValueError):
        max_results = 6
    # YouTube sometimes serves a page without parsable results: retry once,
    # then once more with a simplified query (at most 2 extra fetches).
    attempts = [query, query]
    simplified = _simplify_youtube_query(query)
    if simplified:
        attempts.append(simplified)
    videos: list[dict] = []
    problem: str | None = None
    used = query
    for i, q in enumerate(attempts):
        if i == 1:
            await asyncio.sleep(_YT_RETRY_DELAY)
        videos, problem = await _yt_search_once(q, max_results)
        if problem and problem.startswith("YouTube showed a consent"):
            return problem  # retrying will not get past a consent page
        if videos:
            used = q
            break
    if not videos:
        if problem:
            return problem
        return (
            f"No YouTube videos found for “{query}”. "
            "Do not invent videos; tell the user none were found."
        )
    note = f" (simplified from “{query}”)" if used != query else ""
    query_shown = used
    lines = [f"Found {len(videos)} YouTube videos for “{query_shown}”{note}."]
    for i, v in enumerate(videos, 1):
        meta = " · ".join(x for x in (v["channel"], v["length"], v["views"], v["published"]) if x)
        lines.append(f"{i}. {v['title']} — {meta}\n   {v['url']}")
        if v["snippet"]:
            lines.append(f"   {v['snippet']}")
    return "\n".join(lines)


def _yt_video_id(video: str) -> str | None:
    video = (video or "").strip()
    if _YT_ID_RE.match(video):
        return video
    parsed = urlparse(video if "://" in video else f"https://{video}")
    host = (parsed.hostname or "").removeprefix("www.").removeprefix("m.")
    if host == "youtu.be":
        candidate = parsed.path.lstrip("/").split("/")[0]
    elif host.endswith("youtube.com"):
        if parsed.path == "/watch":
            candidate = (parse_qs(parsed.query).get("v") or [""])[0]
        else:
            parts = [p for p in parsed.path.split("/") if p]
            candidate = parts[1] if len(parts) >= 2 and parts[0] in ("shorts", "embed", "live") else ""
    else:
        return None
    return candidate if _YT_ID_RE.match(candidate) else None


def _yt_parse_chapters(description: str) -> list[str]:
    chapters = []
    for line in description.splitlines():
        m = _YT_CHAPTER_RE.match(line.strip())
        if m:
            chapters.append(f"{m.group(1)} {m.group(2).strip()}")
    # A single timestamp is probably not a chapter list.
    return chapters if len(chapters) >= 2 else []


def _yt_clock(seconds) -> str:
    try:
        total = int(seconds)
    except (TypeError, ValueError):
        return ""
    h, rem = divmod(total, 3600)
    m, s_ = divmod(rem, 60)
    return f"{h}:{m:02d}:{s_:02d}" if h else f"{m}:{s_:02d}"


async def youtube_video(video: str) -> str:
    video_id = _yt_video_id(video)
    if video_id is None:
        return "That does not look like a YouTube link or video id."
    try:
        res = await _yt_get("https://www.youtube.com/watch", {"v": video_id})
    except Exception as exc:
        return f"YouTube lookup failed: {type(exc).__name__}"
    html = res.text
    if _yt_is_consent_page(html, str(res.url)):
        return "YouTube showed a consent page instead of the video, so no details could be read."
    player = _extract_json_after(html, "ytInitialPlayerResponse = ")
    details = (player or {}).get("videoDetails") if isinstance(player, dict) else None
    if not isinstance(details, dict) or not details.get("title"):
        return (
            f"YouTube did not share the page for video {video_id} with this server "
            "(it often blocks data-centre addresses). Use the title, channel, length "
            "and views from the YouTube search results instead."
        )
    micro = ((player.get("microformat") or {}).get("playerMicroformatRenderer")) or {}
    description = str(details.get("shortDescription") or "")
    views = details.get("viewCount")
    try:
        views_text = f"{int(views):,} views"
    except (TypeError, ValueError):
        views_text = ""
    lines = [
        f"YouTube video details: {details.get('title')}",
        f"Channel: {details.get('author', 'unknown')}",
        f"Length: {_yt_clock(details.get('lengthSeconds')) or 'unknown'}",
    ]
    if views_text:
        lines.append(f"Views: {views_text}")
    if micro.get("publishDate"):
        lines.append(f"Published: {str(micro['publishDate'])[:10]}")
    lines.append(f"URL: https://www.youtube.com/watch?v={video_id}")
    if description:
        cut = description[:_YT_DESCRIPTION_CHARS]
        lines.append("Description:\n" + cut + ("…" if len(description) > len(cut) else ""))
    chapters = _yt_parse_chapters(description)
    if chapters:
        lines.append("Chapters:\n" + "\n".join(chapters))
    lines.append("Transcript: not available from this server.")
    return "\n".join(lines)


TOOLS: dict[str, dict] = {
    "web_search": {
        "spec": {
            "type": "function",
            "function": {
                "name": "web_search",
                "description": (
                    "Search the live web (Tavily, Exa, or the private SearXNG metasearch "
                    "engine, depending on configuration, with automatic fallback). Returns "
                    "a JSON list of {title, url, snippet}."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "The search query"},
                    },
                    "required": ["query"],
                },
            },
        },
        "run": web_search,
    },
    "fetch_url": {
        "spec": {
            "type": "function",
            "function": {
                "name": "fetch_url",
                "description": (
                    "Fetch a web page and return its clean main text. Use after web_search "
                    "to read a source before citing it."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "url": {
                            "type": "string",
                            "description": "The http(s) URL to fetch, e.g. a web_search result",
                        },
                    },
                    "required": ["url"],
                },
            },
        },
        "run": fetch_url,
    },
    "youtube_search": {
        "spec": {
            "type": "function",
            "function": {
                "name": "youtube_search",
                "description": (
                    "Search YouTube and get real videos back: title, channel, length, views, "
                    "published date, link and a short description snippet. No transcripts."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "What to search YouTube for"},
                        "max_results": {
                            "type": "integer",
                            "description": "How many videos to return (default 6, max 10)",
                        },
                    },
                    "required": ["query"],
                },
            },
        },
        "run": youtube_search,
    },
    "youtube_video": {
        "spec": {
            "type": "function",
            "function": {
                "name": "youtube_video",
                "description": (
                    "Get details for one YouTube video: title, channel, length, views, "
                    "publish date, description and chapters. Transcripts are not available."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "video": {
                            "type": "string",
                            "description": "A YouTube URL or the 11-character video id",
                        },
                    },
                    "required": ["video"],
                },
            },
        },
        "run": youtube_video,
    },
    "search_documents": {
        "spec": {
            "type": "function",
            "function": {
                "name": "search_documents",
                "description": (
                    "Semantic search over the user's uploaded documents (knowledge base). "
                    "Returns a JSON list of {document, chunk, text, relevance}."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "What to look for"},
                    },
                    "required": ["query"],
                },
            },
        },
        "run": search_documents,
    },
    "sql_query": {
        "spec": {
            "type": "function",
            "function": {
                "name": "sql_query",
                "description": (
                    "Run a READ-ONLY SQL SELECT against the analytics database and get rows "
                    "back. Tables: analytics_sales(region, product, quantity, unit_price, "
                    "sale_date), analytics_customers(region, plan, signup_date). SELECT/WITH "
                    "only — any write or multi-statement query is refused."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "A single read-only SQL SELECT (or WITH ... SELECT) statement",
                        },
                    },
                    "required": ["query"],
                },
            },
        },
        "run": sql_query,
    },
    "send_slack": {
        "spec": {
            "type": "function",
            "function": {
                "name": "send_slack",
                "description": "Send a short text message/digest to the team Slack channel.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "message": {
                            "type": "string",
                            "description": "The message text to post to Slack",
                        },
                    },
                    "required": ["message"],
                },
            },
        },
        "run": send_slack,
    },
    "push_to_crm": {
        "spec": {
            "type": "function",
            "function": {
                "name": "push_to_crm",
                "description": "Upsert a contact record (name/email/company/notes) into the CRM.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "contact_json": {
                            "type": "string",
                            "description": (
                                "JSON object string with contact fields, e.g. "
                                '{"name": "...", "email": "...", "company": "...", '
                                '"notes": "...", "next_steps": "..."}'
                            ),
                        },
                    },
                    "required": ["contact_json"],
                },
            },
        },
        "run": push_to_crm,
    },
}


def specs_for(names: list) -> list[dict]:
    return [TOOLS[n]["spec"] for n in names if n in TOOLS]


async def run_tool(name: str, arguments: dict, *, user_id: uuid.UUID | None = None) -> str:
    """Dispatch a model-requested tool call.

    `user_id` is the caller's identity (the chat turn's Conversation.user_id
    — see the three call sites in services/graph_runtime.py, services/
    chat.py, services/pydantic_runtime.py), optional with a None default so
    existing callers/tests that never pass it are unaffected. `arguments`
    comes straight from the model, so we never blanket-forward **kwargs
    plus user_id into every tool's run() — a model-supplied argument name
    could collide with it. Only search_documents needs caller identity (for
    its ownership filter; see its docstring), so injection is explicit and
    scoped to that one tool.
    """
    if name not in TOOLS:
        return f"Unknown tool: {name}"
    try:
        if name == "search_documents":
            return await TOOLS[name]["run"](**arguments, user_id=user_id)
        return await TOOLS[name]["run"](**arguments)
    except Exception as exc:  # tool failures go back to the model, not the user
        return f"Tool error: {type(exc).__name__}"
