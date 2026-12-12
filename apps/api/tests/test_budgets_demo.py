"""Budgets are read-only in the public demo: every visitor shares one
account, so one visitor setting a cap of zero would block everyone's runs.
Same httpx.AsyncClient + ASGITransport pattern as test_budgets.py."""

import types

from httpx import ASGITransport, AsyncClient

from app.db import engine
from app.main import app
from app.routes import budgets as budgets_route

BODY = {"agent_id": None, "daily_token_limit": 0, "daily_usd_limit": None}


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def test_demo_mode_refuses_budget_changes(monkeypatch) -> None:
    await engine.dispose()
    monkeypatch.setattr(
        budgets_route, "get_settings", lambda: types.SimpleNamespace(demo_login_enabled=True)
    )
    async with _client() as client:
        res = await client.put("/api/v1/budgets", json=BODY)
        assert res.status_code == 403
        assert res.json()["detail"] == (
            "Budgets are fixed in the public demo, so one visitor can't stop everyone's "
            "runs. Run Agent Fleet yourself to change them."
        )
        # Reading stays open, and nothing was written.
        listed = await client.get("/api/v1/budgets")
        assert listed.status_code == 200
        assert listed.json() == []
    await engine.dispose()


async def test_budget_changes_work_when_demo_mode_is_off(monkeypatch) -> None:
    await engine.dispose()
    monkeypatch.setattr(
        budgets_route, "get_settings", lambda: types.SimpleNamespace(demo_login_enabled=False)
    )
    async with _client() as client:
        put = await client.put(
            "/api/v1/budgets",
            json={"agent_id": None, "daily_token_limit": 500, "daily_usd_limit": None},
        )
        assert put.status_code == 200, put.text
        assert put.json()["budget"]["daily_token_limit"] == 500
        cleared = await client.put(
            "/api/v1/budgets",
            json={"agent_id": None, "daily_token_limit": None, "daily_usd_limit": None},
        )
        assert cleared.status_code == 200
        assert cleared.json()["budget"] is None
    await engine.dispose()
