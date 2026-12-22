"""services/tool_data.py: tool output as complete data for the pages."""

import json

from app.services.tool_data import MAX_DATA_BYTES, structured


def test_sql_query_becomes_a_table_with_all_rows() -> None:
    raw = json.dumps(
        {
            "columns": ["region", "revenue"],
            "rows": [["EMEA", 45200.5], ["APAC", 30100], ["AMER", None]],
            "row_count": 3,
            "truncated": False,
        }
    )
    assert structured("sql_query", raw) == {
        "kind": "table",
        "columns": ["region", "revenue"],
        "rows": [["EMEA", 45200.5], ["APAC", 30100], ["AMER", None]],
        "row_count": 3,
        "truncated": False,
    }


def test_table_keeps_the_truncated_flag_and_drops_rows_of_the_wrong_width() -> None:
    raw = json.dumps({"columns": ["a", "b"], "rows": [[1, 2], [3]], "truncated": True})
    data = structured("sql_query", raw)
    assert data is not None
    assert data["rows"] == [[1, 2]] and data["row_count"] == 1 and data["truncated"] is True


def test_web_search_becomes_links_with_cut_snippets() -> None:
    raw = json.dumps(
        [
            {"title": "A", "url": "https://a.example/x", "snippet": "s" * 400},
            {"title": "no link", "url": "ftp://nope"},
            {"url": "https://b.example/"},
        ]
    )
    data = structured("web_search", raw)
    assert data is not None and data["kind"] == "links"
    assert [i["url"] for i in data["items"]] == ["https://a.example/x", "https://b.example/"]
    assert len(data["items"][0]["snippet"]) == 240
    assert data["items"][1]["title"] == "https://b.example/"


def test_search_documents_becomes_passages() -> None:
    raw = json.dumps(
        [
            {"document": "policy.txt", "chunk": 0, "text": "Leave is 27 days.", "relevance": 0.81},
            {"document": "empty.txt", "chunk": 1, "text": ""},
        ]
    )
    assert structured("search_documents", raw) == {
        "kind": "passages",
        "items": [{"document": "policy.txt", "text": "Leave is 27 days.", "relevance": 0.81}],
    }


def test_youtube_search_text_becomes_videos() -> None:
    raw = (
        "Found 3 YouTube videos for “langgraph”.\n"
        "1. LangGraph in 20 minutes — Dev Channel · 20:11 · 1.2M views · 3 months ago\n"
        "   https://www.youtube.com/watch?v=aaaaaaaaaaa\n"
        "   A short snippet.\n"
        "2. Plain title — Another · 1:02:03\n"
        "   https://www.youtube.com/watch?v=bbbbbbbbbbb\n"
        "3. Odd — dash — title — Chan · 12 views\n"
        "   https://www.youtube.com/watch?v=ccccccccccc"
    )
    data = structured("youtube_search", raw)
    assert data is not None and data["kind"] == "videos"
    first, second, third = data["items"]
    assert first == {
        "title": "LangGraph in 20 minutes",
        "url": "https://www.youtube.com/watch?v=aaaaaaaaaaa",
        "channel": "Dev Channel",
        "length": "20:11",
        "views": "1.2M views",
        "published": "3 months ago",
    }
    assert second["length"] == "1:02:03" and "views" not in second
    assert third["title"] == "Odd — dash — title" and third["views"] == "12 views"


def test_youtube_video_becomes_one_video() -> None:
    raw = (
        "YouTube video details: How agents work\n"
        "Channel: Some Channel\n"
        "Length: 12:30\n"
        "Views: 1,234 views\n"
        "Published: 2025-01-02\n"
        "URL: https://www.youtube.com/watch?v=aaaaaaaaaaa\n"
        "Description:\ntext"
    )
    assert structured("youtube_video", raw) == {
        "kind": "videos",
        "items": [
            {
                "title": "How agents work",
                "url": "https://www.youtube.com/watch?v=aaaaaaaaaaa",
                "channel": "Some Channel",
                "length": "12:30",
                "views": "1,234 views",
                "published": "2025-01-02",
            }
        ],
    }
    assert structured("youtube_video", "That does not look like a YouTube link or video id.") is None


def test_fetch_url_becomes_one_link_from_the_call_arguments() -> None:
    page = "Heading\n\n" + "word " * 100
    data = structured("fetch_url", page, {"url": "https://www.example.org/post"})
    assert data is not None
    (item,) = data["items"]
    assert item["title"] == "example.org" and item["url"] == "https://www.example.org/post"
    assert len(item["snippet"]) == 200 and "\n" not in item["snippet"]
    assert structured("fetch_url", page) is None
    assert structured("fetch_url", "Blocked: refusing to fetch internal address", {"url": "http://x.io"}) is None
    assert structured("fetch_url", "Could not read page: the request failed", {"url": "http://x.io"}) is None


def test_anything_unexpected_gives_none_and_never_raises() -> None:
    assert structured("sql_query", "Query error: ProgrammingError") is None
    assert structured("sql_query", '{"columns": [') is None
    assert structured("sql_query", '{"columns": [], "rows": []}') is None
    assert structured("web_search", "No results found.") is None
    assert structured("web_search", "[1, 2, 3]") is None
    assert structured("search_documents", "No documents have been uploaded yet.") is None
    assert structured("send_slack", "Posted to Slack.") is None
    assert structured("mcp_files_read", '{"a": 1}') is None
    assert structured("sql_query", "") is None
    assert structured("sql_query", None) is None  # type: ignore[arg-type]


def test_a_result_above_16_kb_is_not_sent_as_data() -> None:
    big = json.dumps({"columns": ["t"], "rows": [["x" * 1000] for _ in range(20)]})
    assert len(big) > MAX_DATA_BYTES
    assert structured("sql_query", big) is None
