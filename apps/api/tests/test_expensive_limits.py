"""Public-demo protection: (a) the rate-limit key tells demo visitors apart by
IP, (b) every route that starts LLM work sits behind `expensive_limit`, and
(c) the demo refuses to hold more than N schedules / webhooks.

Hermetic like tests/test_ratelimit.py: fresh in-memory limiter storage, no LLM
call, no network. For (b) the limit check runs BEFORE the handler body, so a
route can answer 404 (made-up id) on call 1 and still prove 429 on call 2 —
the point is that the decorator is present and counting, with the handler's
own LLM work either never reached or monkeypatched away.
"""

import uuid
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from limits.storage import MemoryStorage
from starlette.requests import Request

import app.ratelimit as ratelimit
from app.config import DEMO_ACCOUNT_EMAIL, get_settings
from app.db import engine
from app.main import app
from tests.conftest import mint_token


def _use_memory_storage(monkeypatch) -> None:
    storage = MemoryStorage()
    monkeypatch.setattr(ratelimit.limiter, "_storage", storage)
    monkeypatch.setattr(ratelimit.limiter, "_limiter", type(ratelimit.limiter._limiter)(storage))
    monkeypatch.setattr(ratelimit.limiter, "enabled", True)


def _request(*, token: str | None = None, xff: str | None = None, client_host: str = "10.0.0.9"):
    headers = []
    if token is not None:
        headers.append((b"authorization", f"Bearer {token}".encode()))
    if xff is not None:
        headers.append((b"x-forwarded-for", xff.encode()))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "GET",
        "scheme": "http",
        "path": "/",
        "raw_path": b"/",
        "query_string": b"",
        "headers": headers,
        "client": (client_host, 1234),
        "server": ("test", 80),
    }
    return Request(scope)


# --- (a) the key function ---------------------------------------------------


def test_demo_account_in_demo_mode_is_keyed_by_visitor_ip(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    monkeypatch.setattr(get_settings(), "trust_proxy_headers", False)
    token = mint_token(email=DEMO_ACCOUNT_EMAIL)
    assert ratelimit.rate_limit_key(_request(token=token)) == "demo-ip:10.0.0.9"
    # Without trust_proxy_headers a spoofed header is ignored.
    assert (
        ratelimit.rate_limit_key(_request(token=token, xff="203.0.113.9"))
        == "demo-ip:10.0.0.9"
    )


def test_demo_account_honours_trust_proxy_headers(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    monkeypatch.setattr(get_settings(), "trust_proxy_headers", True)
    token = mint_token(email=DEMO_ACCOUNT_EMAIL)
    request = _request(token=token, xff="203.0.113.9, 10.0.0.1")
    assert ratelimit.rate_limit_key(request) == "demo-ip:203.0.113.9"


def test_demo_account_email_match_ignores_case(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    monkeypatch.setattr(get_settings(), "trust_proxy_headers", False)
    token = mint_token(email=DEMO_ACCOUNT_EMAIL.upper())
    assert ratelimit.rate_limit_key(_request(token=token)).startswith("demo-ip:")


def test_other_user_keeps_the_user_key_in_demo_mode(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    token = mint_token(email="owner@example.com")
    assert ratelimit.rate_limit_key(_request(token=token)) == "user:owner@example.com"


def test_demo_email_with_demo_mode_off_keeps_the_user_key(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", False)
    token = mint_token(email=DEMO_ACCOUNT_EMAIL)
    assert ratelimit.rate_limit_key(_request(token=token)) == f"user:{DEMO_ACCOUNT_EMAIL}"


def test_expensive_limit_reads_live_settings(monkeypatch) -> None:
    assert get_settings().rate_limit_expensive == "30/hour;100/day"
    monkeypatch.setattr(get_settings(), "rate_limit_expensive", "3/second")
    assert ratelimit.expensive_limit() == "3/second"


# --- (b) every costly route is limited --------------------------------------

_MISSING = "00000000-0000-0000-0000-000000000001"


async def _noop(*args, **kwargs) -> None:
    return None


async def _async_value(value):
    return value


async def _fake_eval_events(agent_id, user):
    yield {"type": "done"}


def _fake_playground_client():
    completion = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content="OK"))],
        usage=SimpleNamespace(prompt_tokens=1, completion_tokens=1),
    )

    class _Completions:
        async def create(self, **kwargs):
            return completion

    return SimpleNamespace(chat=SimpleNamespace(completions=_Completions()))


# (method, path, json body) — one row per route that starts LLM work.
COSTLY_ROUTES = [
    ("POST", "/api/v1/runs", {"goal": "Say hi"}),
    ("PATCH", f"/api/v1/runs/{_MISSING}/tasks/{_MISSING}", {"status": "todo"}),
    ("POST", f"/api/v1/workflows/{_MISSING}/run", None),
    ("POST", f"/api/v1/schedules/{_MISSING}/run", None),
    ("POST", f"/api/v1/webhooks/{_MISSING}/test", {}),
    ("POST", f"/api/v1/hooks/{_MISSING}", None),
    (
        "POST",
        "/api/v1/playground/run",
        {"user_message": "Say OK.", "model": "test-model", "temperature": 0.2},
    ),
    ("POST", f"/api/v1/agents/{_MISSING}/evals/run", None),
    ("POST", f"/api/v1/agents/{_MISSING}/evals/run/stream", None),
    ("POST", f"/api/v1/agents/{_MISSING}/evals/red-team", None),
    ("POST", "/api/v1/lab/cycles", None),
]


@pytest.mark.parametrize(("method", "path", "body"), COSTLY_ROUTES)
async def test_costly_route_returns_429_on_second_call(monkeypatch, method, path, body) -> None:
    _use_memory_storage(monkeypatch)
    monkeypatch.setattr(get_settings(), "rate_limit_expensive", "1/hour")
    # Nothing below may reach a real LLM or the task queue.
    monkeypatch.setattr("app.routes.runs.dispatch_plan", _noop)
    monkeypatch.setattr("app.routes.runs.dispatch_execute", _noop)
    monkeypatch.setattr("app.routes.workflows.dispatch_execute", _noop)
    monkeypatch.setattr("app.routes.hooks.dispatch_plan", _noop)
    monkeypatch.setattr("app.routes.playground.get_llm_client", _fake_playground_client)
    monkeypatch.setattr("app.routes.evals.stream_eval_events", _fake_eval_events)
    monkeypatch.setattr(
        "app.routes.lab.lab_service.start_cycle", lambda: _async_value(uuid.uuid4())
    )
    await engine.dispose()

    token = mint_token(email=f"costly-{uuid.uuid4().hex[:8]}@agentfleet.test")
    headers = {"Authorization": f"Bearer {token}"}
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test", headers=headers
        ) as client:
            kwargs = {} if body is None else {"json": body}
            first = await client.request(method, path, **kwargs)
            second = await client.request(method, path, **kwargs)
        assert first.status_code != 429, first.text
        assert second.status_code == 429, second.text
        assert int(second.headers["Retry-After"]) > 0
    finally:
        await engine.dispose()


async def test_costly_routes_share_one_budget(monkeypatch) -> None:
    """One budget per visitor across ALL costly routes: launching a mission
    uses up the allowance for running a workflow too (scope, not per route)."""
    _use_memory_storage(monkeypatch)
    monkeypatch.setattr(get_settings(), "rate_limit_expensive", "1/hour")
    monkeypatch.setattr("app.routes.runs.dispatch_plan", _noop)
    await engine.dispose()

    token = mint_token(email=f"shared-{uuid.uuid4().hex[:8]}@agentfleet.test")
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            headers={"Authorization": f"Bearer {token}"},
        ) as client:
            first = await client.post("/api/v1/runs", json={"goal": "Say hi"})
            second = await client.post(f"/api/v1/workflows/{_MISSING}/run")
        assert first.status_code == 201, first.text
        assert second.status_code == 429, second.text
    finally:
        await engine.dispose()


async def test_approving_a_parked_task_is_not_limited(monkeypatch) -> None:
    _use_memory_storage(monkeypatch)
    monkeypatch.setattr(get_settings(), "rate_limit_expensive", "1/hour")
    await engine.dispose()

    token = mint_token(email=f"approve-{uuid.uuid4().hex[:8]}@agentfleet.test")
    path = f"/api/v1/runs/{_MISSING}/tasks/{_MISSING}/approve"
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            headers={"Authorization": f"Bearer {token}"},
        ) as client:
            codes = [(await client.post(path)).status_code for _ in range(3)]
        assert 429 not in codes, codes
    finally:
        await engine.dispose()


async def test_demo_visitors_get_separate_buckets(monkeypatch) -> None:
    """Two visitors, same shared demo login, different IPs: one hitting the
    limit must not block the other."""
    _use_memory_storage(monkeypatch)
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    monkeypatch.setattr(get_settings(), "trust_proxy_headers", True)
    monkeypatch.setattr(get_settings(), "rate_limit_expensive", "1/hour")
    monkeypatch.setattr("app.routes.runs.dispatch_plan", _noop)
    await engine.dispose()

    token = mint_token(email=DEMO_ACCOUNT_EMAIL)
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:

            def post(ip: str):
                return client.post(
                    "/api/v1/runs",
                    json={"goal": "hi"},
                    headers={"Authorization": f"Bearer {token}", "X-Forwarded-For": ip},
                )

            assert (await post("203.0.113.1")).status_code == 201
            assert (await post("203.0.113.1")).status_code == 429
            assert (await post("203.0.113.2")).status_code == 201
    finally:
        await engine.dispose()


# --- (c) demo caps on schedules and webhooks --------------------------------


async def _create_schedule(client: AsyncClient, n: int):
    return await client.post(
        "/api/v1/schedules",
        json={"name": f"cap-{n}", "goal": "Do a thing", "cron": "0 9 * * *"},
    )


async def _create_webhook(client: AsyncClient, n: int):
    return await client.post(
        "/api/v1/webhooks", json={"name": f"cap-{n}", "goal_template": "Handle {payload}"}
    )


async def test_demo_mode_caps_schedules_and_webhooks(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", True)
    monkeypatch.setattr(get_settings(), "demo_max_schedules", 2)
    monkeypatch.setattr(get_settings(), "demo_max_webhooks", 2)
    await engine.dispose()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            for n in range(2):
                assert (await _create_schedule(client, n)).status_code == 201
                assert (await _create_webhook(client, n)).status_code == 201
            sched = await _create_schedule(client, 99)
            hook = await _create_webhook(client, 99)
        assert sched.status_code == 409, sched.text
        assert "already holds 2 schedules" in sched.json()["detail"]
        assert "Delete one first" in sched.json()["detail"]
        assert hook.status_code == 409, hook.text
        assert "already holds 2 webhooks" in hook.json()["detail"]
    finally:
        await engine.dispose()


async def test_no_cap_when_demo_mode_is_off(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "demo_login_enabled", False)
    monkeypatch.setattr(get_settings(), "demo_max_schedules", 1)
    monkeypatch.setattr(get_settings(), "demo_max_webhooks", 1)
    await engine.dispose()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            for n in range(3):
                assert (await _create_schedule(client, n)).status_code == 201
                assert (await _create_webhook(client, n)).status_code == 201
    finally:
        await engine.dispose()
