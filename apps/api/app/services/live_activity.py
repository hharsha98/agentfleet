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


def describe_tool_result(preview: str | None) -> str:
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
            describe_tool_result(event.get("preview")),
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
