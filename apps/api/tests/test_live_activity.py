"""Live activity feed (services/live_activity.py): ring-buffer bounds and the
translation of chat stream frames into one short human sentence."""

import asyncio
import json
import uuid

from app.services import live_activity as la
from app.services import orchestrator
from app.services.chat import _sse


def setup_function() -> None:
    la.clear()


def test_record_and_snapshot_shape() -> None:
    rid = uuid.uuid4()
    la.record(rid, None, "phase", "Planning the mission…")
    la.record(rid, 0, "tool_call", "Searching the web for “x”", tool="web_search")
    snap = la.snapshot(rid)
    assert [e["message"] for e in snap["run"]] == ["Planning the mission…"]
    event = snap["tasks"][0][0]
    assert set(event) == {"t", "kind", "tool", "message"}
    assert event["tool"] == "web_search"
    assert la.snapshot(uuid.uuid4()) == {"run": [], "tasks": {}}


def test_ring_buffers_are_bounded() -> None:
    rid = uuid.uuid4()
    for i in range(50):
        la.record(rid, None, "phase", f"run {i}")
        la.record(rid, 1, "phase", f"task {i}")
    snap = la.snapshot(rid)
    assert len(snap["run"]) == 30
    assert snap["run"][-1]["message"] == "run 49"
    assert len(snap["tasks"][1]) == 25
    assert snap["tasks"][1][0]["message"] == "task 25"


def test_only_200_runs_kept_oldest_dropped() -> None:
    first = uuid.uuid4()
    la.record(first, None, "phase", "oldest")
    for _ in range(200):
        la.record(uuid.uuid4(), None, "phase", "newer")
    assert la.snapshot(first) == {"run": [], "tasks": {}}
    assert len(la._buffers) == 200


def test_tool_call_sentences() -> None:
    d = la.describe_tool_call
    assert d("web_search", {"query": "agents 2026"}) == "Searching the web for “agents 2026”"
    assert d("fetch_url", {"url": "https://www.github.com/langchain-ai/langgraph"}) == (
        "Reading github.com"
    )
    assert d("youtube_search", {"query": "LangGraph tutorial"}) == (
        "Searching YouTube for “LangGraph tutorial”"
    )
    assert d("youtube_video", {"video": "abc"}) == "Looking up video details"
    assert d("search_documents", {"query": "refund"}) == "Searching your documents for “refund”"
    assert d("sql_query", {"query": "select 1"}) == "Running a SQL query"
    assert d("send_slack", {}) == "Using send_slack"


def test_tool_result_sentence_first_line_trimmed() -> None:
    assert la.describe_tool_result("\n  Found 6 YouTube videos.\nsecond") == "Found 6 YouTube videos."
    assert la.describe_tool_result("") == "Got a result"
    assert len(la.describe_tool_result("x" * 500)) == 120


def test_record_frame_writing_once_and_notice_and_error() -> None:
    rid = uuid.uuid4()
    state: dict = {}
    for event in (
        {"type": "token", "content": "a"},
        {"type": "token", "content": "b"},
        {"type": "notice", "kind": "model_switch", "message": "Llama is busy, switched."},
        {"type": "error", "message": "All models are busy."},
    ):
        la.record_frame(rid, 0, event, state)
    messages = [e["message"] for e in la.snapshot(rid)["tasks"][0]]
    assert messages == ["Writing the answer", "Llama is busy, switched.", "All models are busy."]


def test_run_turn_records_activity_without_changing_result(monkeypatch) -> None:
    rid = uuid.uuid4()

    async def fake_stream_chat(conversation_id, prompt):
        yield _sse({"type": "tool_call", "name": "web_search", "arguments": {"query": "q"}})
        yield _sse({"type": "tool_result", "name": "web_search", "preview": "Found 5 results"})
        yield _sse({"type": "token", "content": "hello"})
        yield _sse({"type": "done", "usage": {"tokens_in": 1}})

    monkeypatch.setattr("app.services.orchestrator.stream_chat", fake_stream_chat)
    text, usage, error, _ = asyncio.run(
        orchestrator._run_turn("cid", "p", activity=(rid, 2))
    )
    assert (text, error) == ("hello", None)
    assert usage == {"tokens_in": 1}
    events = la.snapshot(rid)["tasks"][2]
    assert [e["message"] for e in events] == [
        "Searching the web for “q”",
        "Found 5 results",
        "Writing the answer",
    ]
    assert json.dumps(events)  # JSON-serialisable for the API
