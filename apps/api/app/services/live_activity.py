"""In-memory live activity feed for missions (runs).

The mission board wants to show what each agent is doing RIGHT NOW ("Searching
the web for ...", "Reading github.com") without a database column or a
websocket. So the orchestrator drops one short human sentence per event into
small ring buffers keyed by run id, and GET /runs/{id} returns a snapshot.

Deliberately in-process and lossy: buffers are bounded (30 run-level events,
25 per task, 200 runs) and vanish when the API restarts. Durable facts (status,
timestamps, results) live in the database; this is only the "what is it doing
now" decoration.
"""

import re
from collections import OrderedDict, deque
from datetime import datetime, timezone
from threading import Lock
from urllib.parse import urlparse

RUN_EVENT_LIMIT = 30
TASK_EVENT_LIMIT = 25
MAX_RUNS = 200

_lock = Lock()
# run id (str) -> {"run": deque, "tasks": {ordinal: deque}}
_buffers: "OrderedDict[str, dict]" = OrderedDict()


def _key(run_id) -> str:
    return str(run_id)


def record(
    run_id,
    ordinal: int | None,
    kind: str,
    message: str,
    tool: str | None = None,
) -> None:
    """Append one event. `ordinal=None` means a run-level event (planning)."""
    event = {
        "t": datetime.now(timezone.utc).isoformat(),
        "kind": kind,
        "tool": tool,
        "message": message,
    }
    key = _key(run_id)
    with _lock:
        entry = _buffers.get(key)
        if entry is None:
            entry = {"run": deque(maxlen=RUN_EVENT_LIMIT), "tasks": {}}
            _buffers[key] = entry
            while len(_buffers) > MAX_RUNS:
                _buffers.popitem(last=False)  # drop the oldest run
        if ordinal is None:
            entry["run"].append(event)
        else:
            tasks = entry["tasks"]
            if ordinal not in tasks:
                tasks[ordinal] = deque(maxlen=TASK_EVENT_LIMIT)
            tasks[ordinal].append(event)


def snapshot(run_id) -> dict:
    """Copy of everything recorded for a run: {"run": [...], "tasks": {ordinal: [...]}}."""
    with _lock:
        entry = _buffers.get(_key(run_id))
        if entry is None:
            return {"run": [], "tasks": {}}
        return {
            "run": list(entry["run"]),
            "tasks": {o: list(events) for o, events in entry["tasks"].items()},
        }


def clear() -> None:
    """Forget everything (used by tests)."""
    with _lock:
        _buffers.clear()


# --- translating chat stream frames into one human sentence -----------------


def _short(text: str, limit: int) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _domain(url: str) -> str:
    url = (url or "").strip()
    host = urlparse(url if "://" in url else f"https://{url}").hostname or url
    return host.removeprefix("www.") or "a page"


def describe_tool_call(name: str | None, arguments: dict | None) -> str:
    args = arguments if isinstance(arguments, dict) else {}
    query = _short(str(args.get("query") or ""), 80)
    if name == "web_search":
        return f"Searching the web for “{query}”" if query else "Searching the web"
    if name == "fetch_url":
        return f"Reading {_domain(str(args.get('url') or ''))}"
    if name == "youtube_search":
        return f"Searching YouTube for “{query}”" if query else "Searching YouTube"
    if name == "youtube_video":
        return "Looking up video details"
    if name == "search_documents":
        return f"Searching your documents for “{query}”" if query else "Searching your documents"
    if name == "sql_query":
        return "Running a SQL query"
    return f"Using {name or 'a tool'}"


_URL_FIELD_RE = re.compile(r'"url"\s*:\s*"([^"]+)"')
_DOC_FIELD_RE = re.compile(r'"document"\s*:\s*"([^"]+)"')
_ROW_COUNT_RE = re.compile(r'"row_count"\s*:\s*(\d+)')
_COLUMNS_RE = re.compile(r'"columns"\s*:\s*\[([^\]]*)')


def _distinct(values: list[str]) -> list[str]:
    seen: list[str] = []
    for v in values:
        if v and v not in seen:
            seen.append(v)
    return seen


def _join_names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def _tool_aware_result(preview: str, name: str | None) -> str | None:
    """One human sentence for a tool's raw output, or None to fall back to the
    generic first line. Previews are cut at 300 chars so the JSON is often
    truncated: regexes, never json.loads."""
    text = preview.strip()
    if name == "web_search" and text.startswith("["):
        domains = _distinct([_domain(u) for u in _URL_FIELD_RE.findall(text)])[:3]
        return f"Found results from {', '.join(domains)}" if domains else "Got search results"
    if name == "search_documents" and text.startswith("["):
        docs = _distinct(_DOC_FIELD_RE.findall(text))
        if not docs:
            return None
        shown, extra = docs[:2], len(docs) - 2
        label = _join_names(shown) + (f" +{extra} more" if extra > 0 else "")
        return f"Found passages in {label}"
    if name == "sql_query" and text.startswith("{"):
        count = _ROW_COUNT_RE.search(text)
        cols_match = _COLUMNS_RE.search(text)
        cols = (
            ", ".join(re.findall(r'"([^"]+)"', cols_match.group(1))) if cols_match else ""
        )
        if count:
            n = int(count.group(1))
            head = f"Got {n} row{'' if n == 1 else 's'}"
        else:
            head = "Got query results"
        return f"{head}: {cols}" if cols else head
    if name == "fetch_url" and text and not text.startswith(_FETCH_PROBLEMS):
        # A page's first line is often a menu word ("Build"); show its first
        # real sentence instead.
        for line in text.splitlines():
            line = line.strip()
            if len(line) >= 40:
                return f"Read: {_short(line, 110)}"
        return "Read the page"
    return None


# fetch_url's own failure texts: shown as they are.
_FETCH_PROBLEMS = ("Could not read page", "Blocked", "Invalid URL")


def describe_tool_result(preview: str | None, name: str | None = None) -> str:
    special = _tool_aware_result(preview or "", name)
    if special:
        return special
    for line in (preview or "").splitlines():
        line = line.strip()
        if line:
            return _short(line, 120)
    return "Got a result"


def record_frame(run_id, ordinal: int, event: dict, state: dict) -> None:
    """Translate one chat SSE frame (already json-decoded) into an activity
    event. `state` is a per-turn dict used to say "Writing the answer" once."""
    etype = event.get("type")
    if etype == "tool_call":
        name = event.get("name")
        record(run_id, ordinal, "tool_call", describe_tool_call(name, event.get("arguments")), name)
    elif etype == "tool_result":
        record(
            run_id,
            ordinal,
            "tool_result",
            describe_tool_result(event.get("preview"), event.get("name")),
            event.get("name"),
        )
    elif etype == "notice":
        message = event.get("message")
        if message:
            record(run_id, ordinal, "notice", _short(str(message), 200))
    elif etype == "token":
        if not state.get("writing"):
            state["writing"] = True
            record(run_id, ordinal, "phase", "Writing the answer")
    elif etype == "error":
        record(run_id, ordinal, "error", _short(str(event.get("message") or "Error"), 200))
