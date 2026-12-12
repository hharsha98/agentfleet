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


# --- tool-aware result sentences (previews are cut at 300 chars: JSON may be truncated) ---


def test_web_search_result_names_up_to_three_distinct_domains() -> None:
    preview = (
        '[{"title": "Top 13", "url": "https://www.aimultiple.com/agentic-frameworks", "snippet": "a"}, '
        '{"title": "B", "url": "https://ibm.com/think/x", "snippet": "b"}, '
        '{"title": "C", "url": "https://ibm.com/other", "snippet": "c"}, '
        '{"title": "D", "url": "https://langchain.com/", "snippet": "d"}, '
        '{"title": "E", "url": "https://fourth.example.org/", "snip'
    )
    assert (
        la.describe_tool_result(preview, "web_search")
        == "Found results from aimultiple.com, ibm.com, langchain.com"
    )
    assert la.describe_tool_result('[{"title": "no links"}]', "web_search") == "Got search results"


def test_search_documents_result_names_documents_with_a_more_counter() -> None:
    one = '[{"document": "zephyr-policy.txt", "chunk": 0, "text": "Zephyr Corp policy: employees get 27 vac'
    assert la.describe_tool_result(one, "search_documents") == (
        "Found passages in zephyr-policy.txt"
    )
    three = (
        '[{"document": "a.txt", "chunk": 0}, {"document": "b.txt", "chunk": 1}, '
        '{"document": "a.txt", "chunk": 2}, {"document": "c.txt", "chunk": 0}]'
    )
    assert la.describe_tool_result(three, "search_documents") == (
        "Found passages in a.txt and b.txt +1 more"
    )


def test_sql_result_reports_rows_and_columns_even_when_truncated() -> None:
    full = '{"columns": ["region", "total_sales"], "rows": [["EU", 1]], "row_count": 4, "truncated": false}'
    assert la.describe_tool_result(full, "sql_query") == "Got 4 rows: region, total_sales"
    one = '{"columns": ["n"], "rows": [[1]], "row_count": 1}'
    assert la.describe_tool_result(one, "sql_query") == "Got 1 row: n"
    cut = '{"columns": ["region", "total_sales"], "rows": [["EU", 1], ["US", 2], ["AP'
    assert la.describe_tool_result(cut, "sql_query") == "Got query results: region, total_sales"


def test_other_tools_and_unknown_names_keep_the_first_line_behaviour() -> None:
    assert la.describe_tool_result("Could not read page: the site answered 404", "fetch_url") == (
        "Could not read page: the site answered 404"
    )
    assert la.describe_tool_result('[{"url": "https://x.com"}]') == '[{"url": "https://x.com"}]'
    assert la.describe_tool_result("", "web_search") == "Got a result"


def test_a_read_page_shows_its_first_real_sentence() -> None:
    page = "Build\nDocs\nLangChain is the platform for agent engineering, used by many teams.\nMore"
    assert la.describe_tool_result(page, "fetch_url") == (
        "Read: LangChain is the platform for agent engineering, used by many teams."
    )
    assert la.describe_tool_result("Build\nDocs", "fetch_url") == "Read the page"


def test_record_frame_passes_the_tool_name_to_the_description() -> None:
    rid = uuid.uuid4()
    la.record_frame(
        rid,
        0,
        {"type": "tool_result", "name": "web_search", "preview": '[{"url": "https://www.ibm.com/x"}]'},
        {},
    )
    assert la.snapshot(rid)["tasks"][0][0]["message"] == "Found results from ibm.com"
