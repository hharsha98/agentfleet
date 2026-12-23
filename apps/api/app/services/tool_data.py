"""Tool output as data: the complete rows, links, videos or passages a tool
returned, in the shapes of apps/web/lib/tool-data.ts.

The chat stream only carries a 300 character preview of a tool result. Pages
that want to draw a table or source cards need the real thing, so the runtimes
add `structured(...)` as `data` to the `tool_result` frame and to the saved
`tool_calls` entry. It is decoration: anything unexpected gives None and the
function never raises.
"""

import json
import re
from typing import Any
from urllib.parse import urlparse

# A result whose JSON is bigger than this is not sent as data (the preview and
# the answer still work); keeps stream frames and the saved message small.
MAX_DATA_BYTES = 16 * 1024

_SNIPPET_CHARS = 240
_PAGE_SNIPPET_CHARS = 200
_CELL_TYPES = (str, int, float, bool, type(None))
_CLOCK_RE = re.compile(r"^\d{1,2}(:\d{2}){1,2}$")
_VIDEO_LINE_RE = re.compile(r"^\d+\.\s+(?P<title>.+)$")
# fetch_url failure texts (app/tools.py): not a page, so no source card.
_FETCH_PROBLEMS = ("Could not read page", "Blocked", "Invalid URL")


def _is_http(url: Any) -> bool:
    return isinstance(url, str) and url.lower().startswith(("http://", "https://"))


def _table(raw: str) -> dict | None:
    parsed = json.loads(raw)
    columns, rows = parsed.get("columns"), parsed.get("rows")
    if not isinstance(columns, list) or not isinstance(rows, list) or not columns:
        return None
    rows = [
        [v if isinstance(v, _CELL_TYPES) else str(v) for v in row]
        for row in rows
        if isinstance(row, list) and len(row) == len(columns)
    ]
    return {
        "kind": "table",
        "columns": [str(c) for c in columns],
        "rows": rows,
        "row_count": len(rows),
        "truncated": parsed.get("truncated") is True,
    }


def _links(raw: str) -> dict | None:
    items = [
        {
            "title": str(r.get("title") or r["url"]),
            "url": r["url"],
            "snippet": str(r.get("snippet") or "")[:_SNIPPET_CHARS],
        }
        for r in json.loads(raw)
        if isinstance(r, dict) and _is_http(r.get("url"))
    ]
    return {"kind": "links", "items": items} if items else None


def _passages(raw: str) -> dict | None:
    items = [
        {
            "document": str(r.get("document") or "Document"),
            "text": r["text"],
            **({"relevance": r["relevance"]} if isinstance(r.get("relevance"), int | float) else {}),
        }
        for r in json.loads(raw)
        if isinstance(r, dict) and isinstance(r.get("text"), str) and r["text"]
    ]
    return {"kind": "passages", "items": items} if items else None


def _video_meta(meta: str) -> dict:
    """`channel · length · views · published`: parts that were empty are left
    out by youtube_search, so each part is recognised by its look."""
    parts = [p.strip() for p in meta.split(" · ") if p.strip()]
    if not parts:
        return {}
    found = {"channel": parts[0]}
    for part in parts[1:]:
        if _CLOCK_RE.match(part):
            found.setdefault("length", part)
        elif re.search(r"\bviews?$", part):
            found.setdefault("views", part)
        else:
            found.setdefault("published", part)
    return found


def _videos(raw: str) -> dict | None:
    lines = raw.splitlines()
    items: list[dict] = []
    for i, line in enumerate(lines):
        match = _VIDEO_LINE_RE.match(line)
        url = lines[i + 1].strip() if i + 1 < len(lines) else ""
        if not match or not _is_http(url):
            continue
        title, _, meta = match["title"].rpartition(" — ")
        item = {"title": title or match["title"], "url": url}
        item.update(_video_meta(meta) if title else {})
        items.append(item)
    return {"kind": "videos", "items": items} if items else None


def _single_video(raw: str) -> dict | None:
    """youtube_video: `Label: value` lines, one video."""
    fields: dict[str, str] = {}
    for line in raw.splitlines()[:8]:
        label, sep, value = line.partition(": ")
        if sep:
            fields.setdefault(label, value.strip())
    url, title = fields.get("URL", ""), fields.get("YouTube video details", "")
    if not title or not _is_http(url):
        return None
    item = {"title": title, "url": url}
    for key, label in (("channel", "Channel"), ("length", "Length"), ("views", "Views"), ("published", "Published")):
        if fields.get(label):
            item[key] = fields[label]
    return {"kind": "videos", "items": [item]}


def _page(raw: str, args: dict) -> dict | None:
    url = args.get("url")
    if not _is_http(url) or raw.startswith(_FETCH_PROBLEMS):
        return None
    domain = (urlparse(url).hostname or url).removeprefix("www.")
    snippet = " ".join(raw.split())[:_PAGE_SNIPPET_CHARS]
    return {"kind": "links", "items": [{"title": domain, "url": url, "snippet": snippet}]}


def structured(name: str, raw: str, args: dict | None = None) -> dict | None:
    """The tool's output as a `ToolData` object, or None when it has no such
    shape. Call it with the output BEFORE the injection notice is added, and
    not at all when the guardrail flagged the output."""
    try:
        if not isinstance(raw, str) or not raw.strip():
            return None
        text = raw.strip()
        if name == "sql_query":
            data = _table(text) if text.startswith("{") else None
        elif name == "web_search":
            data = _links(text) if text.startswith("[") else None
        elif name == "search_documents":
            data = _passages(text) if text.startswith("[") else None
        elif name == "youtube_search":
            data = _videos(text)
        elif name == "youtube_video":
            data = _single_video(text)
        elif name == "fetch_url":
            data = _page(text, args if isinstance(args, dict) else {})
        else:
            data = None
        if data is None or len(json.dumps(data, ensure_ascii=False)) > MAX_DATA_BYTES:
            return None
        return data
    except Exception:
        return None
