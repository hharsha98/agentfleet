import asyncio

from app.tools import TOOLS, run_tool, specs_for


def test_specs_for_filters_unknown_names() -> None:
    assert specs_for(["web_search", "not_a_tool"]) == [TOOLS["web_search"]["spec"]]
    assert specs_for([]) == []


def test_specs_for_includes_fetch_url_and_search_documents() -> None:
    names = ["web_search", "fetch_url", "search_documents", "not_a_tool"]
    specs = specs_for(names)
    assert specs == [
        TOOLS["web_search"]["spec"],
        TOOLS["fetch_url"]["spec"],
        TOOLS["search_documents"]["spec"],
    ]


def test_run_tool_unknown_name_is_safe() -> None:
    result = asyncio.run(run_tool("not_a_tool", {}))
    assert "Unknown tool" in result


def test_web_search_against_local_searxng() -> None:
    """Integration: requires the SearXNG container from docker compose."""
    result = asyncio.run(run_tool("web_search", {"query": "python"}))
    # Cold instances may return no results — both outcomes prove the plumbing.
    assert isinstance(result, str) and len(result) > 0


def test_fetch_url_rejects_non_http_scheme() -> None:
    result = asyncio.run(run_tool("fetch_url", {"url": "not-a-url"}))
    assert result == "Invalid URL"

    result = asyncio.run(run_tool("fetch_url", {"url": "ftp://example.com/file"}))
    assert result == "Invalid URL"


def test_fetch_url_blocks_loopback_address() -> None:
    """SSRF guard: an agent must never be able to reach internal services."""
    result = asyncio.run(run_tool("fetch_url", {"url": "http://127.0.0.1:8000/health"}))
    assert result == "Blocked: refusing to fetch internal address"


def test_fetch_url_blocks_localhost_hostname() -> None:
    result = asyncio.run(run_tool("fetch_url", {"url": "http://localhost/"}))
    assert result == "Blocked: refusing to fetch internal address"


# --- document search relevance floor and plain-English fetch errors -------------------


def test_filter_relevant_rows_drops_weak_matches() -> None:
    from app.tools import filter_relevant_rows

    rows = [
        ("strong", 0, "a.txt", 0.2),  # relevance 0.8
        ("edge", 1, "a.txt", 0.4),  # relevance 0.6 -> kept (>=)
        ("unrelated", 2, "b.txt", 0.55),  # relevance 0.45
    ]
    kept = filter_relevant_rows(rows, 0.6)
    assert [r[0] for r in kept] == ["strong", "edge"]
    assert filter_relevant_rows(rows, 0.9) == []
    assert len(filter_relevant_rows(rows, 0.0)) == 3


def test_shared_word_share_counts_the_words_that_carry_the_question() -> None:
    from app.tools import shared_word_share

    note = "The harbour ferry leaves at nine."
    assert shared_word_share("When does the ferry leave?", note) == 1.0
    assert shared_word_share("When does the ferry sink?", note) == 0.5
    assert shared_word_share("What is the capital of Peru?", note) == 0.0
    assert shared_word_share("Who was there?", note) == 0.0  # only filler words


def test_fetch_errors_are_plain_english() -> None:
    import httpx

    from app.tools import describe_fetch_error

    request = httpx.Request("GET", "https://example.com/x")
    status = httpx.HTTPStatusError(
        "boom", request=request, response=httpx.Response(404, request=request)
    )
    assert describe_fetch_error(status) == "Could not read page: the site answered 404"
    assert describe_fetch_error(httpx.ReadTimeout("slow")) == (
        "Could not read page: the site did not answer in time"
    )
    assert describe_fetch_error(httpx.ConnectTimeout("slow")) == (
        "Could not read page: the site did not answer in time"
    )
    assert describe_fetch_error(RuntimeError("x")) == "Could not read page: the request failed"
