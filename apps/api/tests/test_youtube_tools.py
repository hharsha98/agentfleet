"""YouTube tools: parsing of hand-written minimal fixtures, no network."""

import asyncio
import json

import httpx

from app import tools


def _results_html(videos: list[dict]) -> str:
    data = {
        "contents": {
            "sectionList": [
                {"adSlotRenderer": {"title": "An ad"}},
                {"channelRenderer": {"channelId": "UC123"}},
                *[{"videoRenderer": v} for v in videos],
            ]
        }
    }
    return f"<html><script>var ytInitialData = {json.dumps(data)};</script></html>"


def _video(vid: str, title: str, **extra) -> dict:
    base = {
        "videoId": vid,
        "title": {"runs": [{"text": title}]},
        "ownerText": {"runs": [{"text": "Fake Channel"}]},
        "viewCountText": {"simpleText": "1,234 views"},
        "lengthText": {"simpleText": "12:34"},
        "publishedTimeText": {"simpleText": "2 months ago"},
        "detailedMetadataSnippets": [{"snippetText": {"runs": [{"text": "Learn "}, {"text": "things"}]}}],
    }
    base.update(extra)
    return base


def _patch_get(monkeypatch, html: str, url: str = "https://www.youtube.com/results") -> list:
    calls: list = []

    async def fake_get(u, params=None):
        calls.append((u, params))
        return httpx.Response(200, text=html, request=httpx.Request("GET", url))

    monkeypatch.setattr(tools, "_yt_get", fake_get)
    return calls


def test_search_parses_videos_and_skips_ads_shorts_duplicates(monkeypatch) -> None:
    html = _results_html(
        [
            _video("aaaaaaaaaaa", "First video"),
            _video("bbbbbbbbbbb", "A short", navigationEndpoint={"reelWatchEndpoint": {}}),
            _video("aaaaaaaaaaa", "Duplicate"),
            _video("ccccccccccc", "No snippet", detailedMetadataSnippets=None),
        ]
    )
    calls = _patch_get(monkeypatch, html)
    out = asyncio.run(tools.run_tool("youtube_search", {"query": "LangGraph tutorial"}))
    lines = out.splitlines()
    assert lines[0] == "Found 2 YouTube videos for “LangGraph tutorial”."
    assert "1. First video — Fake Channel · 12:34 · 1,234 views · 2 months ago" in out
    assert "https://www.youtube.com/watch?v=aaaaaaaaaaa" in out
    assert "Learn things" in out
    assert "A short" not in out and "Duplicate" not in out
    assert calls == [("https://www.youtube.com/results", {"search_query": "LangGraph tutorial"})]


def test_search_respects_max_results(monkeypatch) -> None:
    html = _results_html([_video(f"{i:011d}", f"V{i}") for i in range(8)])
    _patch_get(monkeypatch, html)
    out = asyncio.run(tools.youtube_search("x", max_results=3))
    assert out.startswith("Found 3 YouTube videos")


def test_search_consent_page_and_empty(monkeypatch) -> None:
    _patch_get(monkeypatch, "<html>Before you continue consent.youtube.com</html>")
    assert "consent page" in asyncio.run(tools.youtube_search("x"))
    _patch_get(monkeypatch, "<html>nothing here</html>")
    assert asyncio.run(tools.youtube_search("x")).startswith("No YouTube videos found for “x”.")
    _patch_get(monkeypatch, _results_html([]))
    assert "No YouTube videos found" in asyncio.run(tools.youtube_search("x"))


def test_search_network_error_is_friendly(monkeypatch) -> None:
    async def boom(u, params=None):
        raise httpx.ConnectTimeout("slow")

    monkeypatch.setattr(tools, "_yt_get", boom)
    assert asyncio.run(tools.youtube_search("x")) == "YouTube search failed: ConnectTimeout"


def _watch_html(description: str) -> str:
    player = {
        "videoDetails": {
            "videoId": "aaaaaaaaaaa",
            "title": "A great talk",
            "author": "Fake Channel",
            "lengthSeconds": "3725",
            "viewCount": "1234567",
            "shortDescription": description,
        },
        "microformat": {"playerMicroformatRenderer": {"publishDate": "2025-05-20T08:00:00-07:00"}},
    }
    return f"<script>var ytInitialPlayerResponse = {json.dumps(player)};var meta = {{}};</script>"


def test_video_details_chapters_and_transcript_line(monkeypatch) -> None:
    description = "Intro text\n0:00 Intro\n1:02 - Setup\n1:05:30 Wrap up\nlinks: https://x.dev"
    calls = _patch_get(monkeypatch, _watch_html(description), "https://www.youtube.com/watch")
    out = asyncio.run(tools.run_tool("youtube_video", {"video": "https://youtu.be/aaaaaaaaaaa?t=5"}))
    assert out.splitlines()[0].startswith("YouTube video details: A great talk")
    assert "Channel: Fake Channel" in out
    assert "Length: 1:02:05" in out
    assert "Views: 1,234,567 views" in out
    assert "Published: 2025-05-20" in out
    assert "Chapters:\n0:00 Intro\n1:02 Setup\n1:05:30 Wrap up" in out
    assert out.rstrip().endswith("Transcript: not available from this server.")
    assert calls == [("https://www.youtube.com/watch", {"v": "aaaaaaaaaaa"})]


def test_video_description_capped(monkeypatch) -> None:
    _patch_get(monkeypatch, _watch_html("y" * 5000), "https://www.youtube.com/watch")
    out = asyncio.run(tools.youtube_video("aaaaaaaaaaa"))
    body = out.split("Description:\n", 1)[1].split("\nTranscript", 1)[0]
    assert len(body) <= 1501


def test_video_bad_input_consent_and_missing(monkeypatch) -> None:
    assert "does not look like" in asyncio.run(tools.youtube_video("https://example.com/x"))
    _patch_get(monkeypatch, "<html>consent.youtube.com</html>", "https://consent.youtube.com/m")
    assert "consent page" in asyncio.run(tools.youtube_video("aaaaaaaaaaa"))
    _patch_get(monkeypatch, "<html>no player</html>", "https://www.youtube.com/watch")
    missing = asyncio.run(tools.youtube_video("aaaaaaaaaaa"))
    assert "did not share the page for video aaaaaaaaaaa" in missing
    assert "search results instead" in missing


def test_video_id_parsing() -> None:
    f = tools._yt_video_id
    assert f("aaaaaaaaaaa") == "aaaaaaaaaaa"
    assert f("https://www.youtube.com/watch?v=jGg_1h0qzaM&t=3") == "jGg_1h0qzaM"
    assert f("https://www.youtube.com/shorts/jGg_1h0qzaM") == "jGg_1h0qzaM"
    assert f("youtu.be/jGg_1h0qzaM") == "jGg_1h0qzaM"
    assert f("https://vimeo.com/123") is None


def test_tools_registered_and_fetch_cap() -> None:
    assert tools.specs_for(["youtube_search", "youtube_video"]) == [
        tools.TOOLS["youtube_search"]["spec"],
        tools.TOOLS["youtube_video"]["spec"],
    ]
    assert tools._FETCH_TRUNCATE_CHARS == 4000


def test_seed_gives_youtube_agent_the_real_tools_and_research_agents_an_efficiency_line() -> None:
    from scripts.seed_agents import BUILTIN, EFFICIENCY_NOTE, _harden

    by_slug = {a["slug"]: a for a in _harden(BUILTIN)}
    assert by_slug["youtube-research"]["tools"] == ["youtube_search", "youtube_video", "web_search"]
    assert "Transcripts are not available" in by_slug["youtube-research"]["system_prompt"] or (
        "transcripts are not available" in by_slug["youtube-research"]["system_prompt"]
    )
    for slug in ("deep-research", "market-intelligence", "web-navigator", "outreach"):
        assert by_slug[slug]["system_prompt"].count(EFFICIENCY_NOTE) == 1
    assert by_slug["youtube-research"]["system_prompt"].count("Safety rules") == 1


def _patch_sequence(monkeypatch, pages: list[str]) -> list:
    """Fake _yt_get that serves `pages` in order (last one repeats) and skips the retry sleep."""
    calls: list = []

    async def fake_get(u, params=None):
        calls.append(params["search_query"])
        html = pages[min(len(calls) - 1, len(pages) - 1)]
        return httpx.Response(200, text=html, request=httpx.Request("GET", u))

    async def no_sleep(_s):
        return None

    monkeypatch.setattr(tools, "_yt_get", fake_get)
    monkeypatch.setattr(tools.asyncio, "sleep", no_sleep)
    return calls


def test_search_retries_same_query_once(monkeypatch) -> None:
    ok = _results_html([_video("aaaaaaaaaaa", "First")])
    calls = _patch_sequence(monkeypatch, ["<html>nothing</html>", ok])
    out = asyncio.run(tools.youtube_search("LangGraph tutorial 2026"))
    assert calls == ["LangGraph tutorial 2026"] * 2
    assert out.startswith("Found 1 YouTube videos for “LangGraph tutorial 2026”.")
    assert "simplified" not in out


def test_search_falls_back_to_simplified_query_honestly(monkeypatch) -> None:
    ok = _results_html([_video("aaaaaaaaaaa", "First")])
    calls = _patch_sequence(monkeypatch, ["<html>x</html>", "<html>x</html>", ok])
    out = asyncio.run(tools.youtube_search("LangGraph tutorial 2026"))
    assert calls == ["LangGraph tutorial 2026", "LangGraph tutorial 2026", "LangGraph"]
    assert out.splitlines()[0] == (
        "Found 1 YouTube videos for “LangGraph” (simplified from “LangGraph tutorial 2026”)."
    )


def test_search_all_empty_says_do_not_invent(monkeypatch) -> None:
    calls = _patch_sequence(monkeypatch, ["<html>x</html>"])
    out = asyncio.run(tools.youtube_search("LangGraph tutorial 2026"))
    assert len(calls) == 3
    assert out == (
        "No YouTube videos found for “LangGraph tutorial 2026”. "
        "Do not invent videos; tell the user none were found."
    )


def test_simplify_query_rules() -> None:
    assert tools._simplify_youtube_query("best CrewAI course for beginners 2025") == "CrewAI"
    assert tools._simplify_youtube_query("LangGraph") is None
    assert tools._simplify_youtube_query("tutorial 2026") is None
