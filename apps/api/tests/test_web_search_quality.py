"""web_search quality: SearXNG cleaning, relevance filter, Wikipedia merge. No network."""

import json

import pytest

from app import tools


class _Resp:
    def __init__(self, data):
        self._data = data

    def raise_for_status(self):
        pass

    def json(self):
        return self._data


def _fake_client(data, seen=None, fail=False):
    class _Client:
        def __init__(self, *a, **kw):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, params=None, headers=None):
            if seen is not None:
                seen.append({"url": url, "params": params, "headers": headers})
            if fail:
                raise RuntimeError("boom")
            return _Resp(data)

    return _Client


def _wiki(*titles):
    return {
        "query": {
            "search": [
                {"title": t, "snippet": f'A <span class="searchmatch">{t}</span> &amp; more'}
                for t in titles
            ]
        }
    }


@pytest.fixture(autouse=True)
def _searxng_only(monkeypatch):
    monkeypatch.setattr(tools.get_settings(), "web_search_provider", "searxng", raising=False)


async def test_searxng_drops_junk_and_hostless(monkeypatch):
    raw = {
        "results": [
            {"title": "TOP 14 - Site Officiel", "url": "https://top14.lnr.fr/", "content": "rugby"},
            {"title": "EV charging networks in Germany", "url": "http:///go/v1/abc", "content": "Germany charging"},
            {"title": "Germany EV charging networks", "url": "https://ev.example.com/de", "content": "network"},
            {"title": "Germany EV charging networks", "url": "https://ev.example.com/de", "content": "network"},
            {"title": "x", "url": "ftp://files.example.com/a", "content": "ev charging germany"},
        ]
    }
    monkeypatch.setattr(tools.httpx, "AsyncClient", _fake_client(raw))
    out = await tools._search_searxng("top EV-charging networks in Germany", 5)
    assert [r["url"] for r in out] == ["https://ev.example.com/de"]
    assert all(set(r) == {"title", "url", "snippet"} for r in out)


async def test_wikipedia_uses_descriptive_ua_and_strips_html(monkeypatch):
    seen: list = []
    monkeypatch.setattr(tools.httpx, "AsyncClient", _fake_client(_wiki("Charging station"), seen))
    out = await tools._search_wikipedia("EV charging", 5)
    assert seen[0]["headers"]["User-Agent"] == tools._WIKI_USER_AGENT
    assert "AgentFleet" in tools._WIKI_USER_AGENT
    assert out == [
        {
            "title": "Charging station",
            "url": "https://en.wikipedia.org/wiki/Charging_station",
            "snippet": "A Charging station & more",
        }
    ]


async def test_wikipedia_error_returns_empty(monkeypatch):
    monkeypatch.setattr(tools.httpx, "AsyncClient", _fake_client({}, fail=True))
    assert await tools._search_wikipedia("x", 5) == []


def _patch_sources(monkeypatch, web, wiki):
    async def _web(q, k):
        if isinstance(web, Exception):
            raise web
        return web

    async def _wk(q, k):
        return wiki

    monkeypatch.setattr(tools, "_search_web_provider", _web)
    monkeypatch.setattr(tools, "_search_wikipedia", _wk)


def _r(n):
    return {"title": f"t{n}", "url": f"https://e.com/{n}", "snippet": "s"}


async def test_wikipedia_merged_after_web(monkeypatch):
    _patch_sources(monkeypatch, [_r(i) for i in range(4)], [_r(10), _r(11)])
    out = json.loads(await tools.web_search("q", 5))
    assert [r["url"] for r in out] == [f"https://e.com/{i}" for i in (0, 1, 2, 3, 10)]


async def test_wikipedia_only_when_web_empty(monkeypatch):
    _patch_sources(monkeypatch, [], [_r(i) for i in range(10, 17)])
    out = json.loads(await tools.web_search("q"))
    assert len(out) == 5 and out[0]["url"] == "https://e.com/10"


async def test_dedupe_and_string_max_results(monkeypatch):
    _patch_sources(monkeypatch, [_r(1), _r(1), _r(2)], [_r(2), _r(3), _r(4), _r(5)])
    out = json.loads(await tools.web_search("q", "3"))
    assert [r["url"] for r in out] == [f"https://e.com/{i}" for i in (1, 2, 3)]


async def test_both_sources_failing(monkeypatch):
    _patch_sources(monkeypatch, RuntimeError("x"), [])
    assert await tools.web_search("q") == "No results found."


async def test_searxng_end_to_end_junk_goes_wikipedia_only(monkeypatch):
    junk = {"results": [{"title": "TOP 14", "url": "https://top14.lnr.fr/", "content": "rugby"}]}

    class _C(_fake_client(junk)):
        async def get(self, url, params=None, headers=None):
            if "wikipedia" in url:
                return _Resp(_wiki("Charging station"))
            return _Resp(junk)

    monkeypatch.setattr(tools.httpx, "AsyncClient", _C)
    out = json.loads(await tools.web_search("top EV-charging networks in Germany"))
    assert [r["title"] for r in out] == ["Charging station"]
