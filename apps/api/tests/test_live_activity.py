"""Live activity feed (services/live_activity.py): ring-buffer bounds and the
translation of chat stream frames into one short human sentence."""

import asyncio
import json
import re
import uuid

from app.services import live_activity as la
from app.services.guardrails import DEFENSE_NOTICE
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
    assert d("sql_query", {"query": "select 1"}) == "Looking up numbers in the database"
    assert d("send_slack", {}) == "Posting to Slack"
    assert d("push_to_crm", {}) == "Adding a contact to the CRM"
    assert d("mcp_files_read_file", {}) == "Using the files read file tool"
    assert d("something_new", {}) == "Using something new"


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
    assert la.describe_tool_result(full, "sql_query") == "Got 4 rows: region, total sales"
    one = '{"columns": ["n"], "rows": [[1]], "row_count": 1}'
    assert la.describe_tool_result(one, "sql_query") == "Got 1 row: n"
    cut = '{"columns": ["region", "total_sales"], "rows": [["EU", 1], ["US", 2], ["AP'
    assert la.describe_tool_result(cut, "sql_query") == "Got query results: region, total sales"


def test_other_tools_and_unknown_names_keep_the_first_line_behaviour() -> None:
    assert la.describe_tool_result("Could not read page: the site answered 404", "fetch_url") == (
        "Could not read page: the site answered 404"
    )
    assert la.describe_tool_result('[{"url": "https://x.com"}]') == "Got a result"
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


# --- plain sentences for every tool and every kind of result (mission board) -----------

# The board must never show JSON, braces, SQL, snake_case or a long address.
_NOT_PLAIN = re.compile(r'[{}]|":|\[\{|\b[a-z]+_[a-z_]+\b|select |https?://[^\s]{40,}', re.IGNORECASE)


def _assert_plain(sentence: str) -> None:
    assert sentence and not _NOT_PLAIN.search(sentence), sentence


def test_every_tool_call_is_a_plain_sentence() -> None:
    long_url = "https://www.example.com/a/very/long/path/with_snake_case?x=1&y=2"
    for name, args in (
        ("web_search", {"query": "agents"}),
        ("fetch_url", {"url": long_url}),
        ("youtube_search", {"query": "x"}),
        ("youtube_video", {"video": long_url}),
        ("search_documents", {"query": "leave"}),
        ("sql_query", {"query": "SELECT region, SUM(total_sales) FROM sales"}),
        ("send_slack", {"message": "hi"}),
        ("push_to_crm", {"contact_json": "{}"}),
        ("mcp_files_read_file", {"path": "/a/b"}),
        ("brand_new_tool", {}),
        (None, None),
    ):
        _assert_plain(la.describe_tool_call(name, args))


def test_results_that_are_json_never_reach_the_board() -> None:
    cases = [
        # a database answer that arrived behind the guardrail notice, cut at 300 characters
        (DEFENSE_NOTICE + '{"columns": ["region", "total_sales"], "rows": [["EMEA", 4520', "sql_query"),
        ('{"columns": ["total_sales"], "rows": [[1]], "row_count": 1}', None),
        ('[{"title": "Top 13", "url": "https://aimultiple.com/frameworks", "snippet": "a"}]', None),
        ('[{"document": "policy.txt", "text": "Leave is 27 days"}]', None),
        ('[{"chunk": 0, "text": "Leave is 27 days", "relevance": 0.8}]', "search_documents"),
        ('{"status": "ok", "items": [1, 2]}', "mcp_files_list"),
        ('{\n  "a": 1\n}', "fetch_url"),
        ('{"error_code": 500, "message": "bad"}', "fetch_url"),
        ('{"a": 1}', "youtube_search"),
    ]
    for preview, name in cases:
        _assert_plain(la.describe_tool_result(preview, name))


def test_defense_notice_is_not_shown_as_the_result() -> None:
    preview = DEFENSE_NOTICE + '[{"title": "A", "url": "https://www.ibm.com/x", "snippet": "s"}]'
    assert la.describe_tool_result(preview, "web_search") == "Found results from ibm.com"
    assert la.describe_tool_result(DEFENSE_NOTICE + "Plain page text here.", "mcp_x") == (
        "Plain page text here."
    )


def test_errors_and_empty_results_are_plain_sentences() -> None:
    d = la.describe_tool_result
    assert d("Query error: ProgrammingError", "sql_query") == "The database query did not work"
    assert d("Refused: only SELECT/WITH (read-only) queries are allowed.", "sql_query") == (
        "The database query was not allowed"
    )
    assert d("Blocked: refusing to fetch internal address", "fetch_url") == (
        "That address is blocked for safety, so it was skipped"
    )
    assert d("Invalid URL", "fetch_url") == "That was not a valid web address"
    assert d("No results found.", "web_search") == "The web search found nothing"
    assert d("No documents have been uploaded yet.", "search_documents") == (
        "There are no documents to search yet"
    )
    assert d("No relevant passages found in the uploaded documents.", "search_documents") == (
        "Found nothing relevant in your documents"
    )
    assert d("Tool error: KeyError", "mcp_x") == "The tool ran into a problem"
    assert d("Slack error: ConnectError", "send_slack") == "Could not post to Slack"
    assert d("Posted to Slack.", "send_slack") == "Posted to Slack."
    assert d("   \n ", "sql_query") == "Got a result"
    assert d(None, "web_search") == "Got a result"
    assert d("YouTube lookup failed: ReadTimeout", "youtube_video") == "YouTube would not share that"


def test_youtube_results_are_plain() -> None:
    d = la.describe_tool_result
    assert d("Found 6 YouTube videos for “langgraph”.\n1. A — B", "youtube_search") == (
        "Found 6 YouTube videos for “langgraph”."
    )
    assert d("YouTube video details: How agents work\nChannel: X", "youtube_video") == (
        "Looked up the video: How agents work"
    )


def test_long_addresses_are_cut_to_the_domain() -> None:
    page = "The article at https://www.example.com/a/very/long/path?x=1&y=2 explains the whole idea well."
    line = la.describe_tool_result(page, "fetch_url")
    assert line == "Read: The article at example.com explains the whole idea well."
    assert la.describe_tool_result("Saved to https://docs.example.org/x/y/z.", "mcp_docs") == (
        "Saved to docs.example.org"
    )


def test_a_tool_call_the_runtime_made_after_an_announcement_says_writing_again() -> None:
    rid = uuid.uuid4()
    state: dict = {}
    for event in (
        {"type": "token", "content": "Let's run this query"},
        {"type": "reset_answer"},
        {"type": "tool_call", "name": "sql_query", "arguments": {"query": "select 1"}},
        {"type": "token", "content": "The answer"},
    ):
        la.record_frame(rid, 0, event, state)
    assert [e["message"] for e in la.snapshot(rid)["tasks"][0]] == [
        "Writing the answer",
        "Looking up numbers in the database",
        "Writing the answer",
    ]


def test_error_and_notice_lines_are_plain() -> None:
    rid = uuid.uuid4()
    la.record_frame(rid, 0, {"type": "error", "message": '{"error": {"code": 500}}'}, {})
    la.record_frame(rid, 0, {"type": "notice", "message": "Busy: see https://a.example.com/very/long/x?y=1"}, {})
    assert [e["message"] for e in la.snapshot(rid)["tasks"][0]] == [
        "Something went wrong",
        "Busy: see a.example.com",
    ]


def test_run_turn_drops_the_text_that_only_announced_a_rescued_call(monkeypatch) -> None:
    async def fake_stream_chat(conversation_id, prompt):
        yield _sse({"type": "token", "content": "Let's run this query"})
        yield _sse({"type": "reset_answer"})
        yield _sse({"type": "token", "content": "Two regions."})
        yield _sse({"type": "done", "usage": {}})

    monkeypatch.setattr("app.services.orchestrator.stream_chat", fake_stream_chat)
    text, _usage, error, _ = asyncio.run(orchestrator._run_turn("cid", "p"))
    assert (text, error) == ("Two regions.", None)
