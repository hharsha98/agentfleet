"""Slow work must not keep a database connection.

The pool is small on purpose (see db_pool_* in app/config.py). A request that
waited for an AI answer or a web page used to keep its connection until the
last word was sent, so five open answers left none for anybody and every one
of them then stood still for db_pool_timeout_seconds. Each test looks at the
pool at the moment the slow part starts and expects no connection in use.

No test calls a real model or the network.
"""

from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient

from app.db import SessionLocal, engine
from app.main import app
from app.models import EMBEDDING_DIM, Run


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def _in_use() -> int:
    return engine.sync_engine.pool.checkedout()


def _fake_model(seen: list[int], reply: str):
    async def create(**_kwargs):
        seen.append(_in_use())
        message = SimpleNamespace(content=reply)
        return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)

    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))


async def test_a_chat_answer_does_not_keep_the_connection_of_its_request(monkeypatch) -> None:
    seen: list[int] = []

    async def fake_answer(_conversation_id, _text):
        seen.append(_in_use())
        yield 'data: {"type": "done", "usage": {}}\n\n'

    for runner in ("stream_chat", "stream_chat_graph", "stream_chat_pydantic"):
        monkeypatch.setattr(f"app.routes.chat.{runner}", fake_answer)

    async with _client() as client:
        agent = (await client.get("/api/v1/agents")).json()[0]
        chat = (await client.post("/api/v1/conversations", json={"agent_id": agent["id"]})).json()
        res = await client.post(
            f"/api/v1/conversations/{chat['id']}/messages", json={"content": "Hello"}
        )
        assert res.status_code == 200
    assert seen == [0]
    await engine.dispose()


@pytest.mark.parametrize("path", ["run", "run/stream", "red-team"])
async def test_a_test_run_does_not_keep_a_connection(monkeypatch, path) -> None:
    seen: list[int] = []

    async def fake_agent(_agent, _text):
        seen.append(_in_use())
        return "Paris"

    async def fake_judge(*_args):
        return True, "fine"

    monkeypatch.setattr("app.services.evals.run_agent_once", fake_agent)
    monkeypatch.setattr("app.services.evals.judge", fake_judge)

    async with _client() as client:
        agent = (await client.get("/api/v1/agents")).json()[0]
        base = f"/api/v1/agents/{agent['id']}/evals"
        for question in ("Capital of France?", "And its largest city?"):
            made = await client.post(
                f"{base}/cases", json={"input": question, "expected_contains": ["paris"]}
            )
            assert made.status_code < 300
        res = await client.post(f"{base}/{path}")
        assert res.status_code == 200
    assert len(seen) >= 2
    assert set(seen) == {0}
    await engine.dispose()


async def test_a_playground_run_does_not_keep_a_connection(monkeypatch) -> None:
    seen: list[int] = []
    monkeypatch.setattr("app.routes.playground.get_llm_client", lambda: _fake_model(seen, "Hi"))
    async with _client() as client:
        res = await client.post(
            "/api/v1/playground/run", json={"model": "any", "user_message": "Hello"}
        )
        assert res.status_code == 200
        assert res.json()["output"] == "Hi"
    assert seen == [0]
    await engine.dispose()


async def test_reading_a_web_page_does_not_keep_a_connection(monkeypatch) -> None:
    seen: list[int] = []

    async def fake_page(_url, _limit):
        seen.append(_in_use())
        return "Bees", "Bees visit flowers and carry pollen from one to the next."

    monkeypatch.setattr("app.routes.documents.read_page", fake_page)
    monkeypatch.setattr(
        "app.services.ingest.embed_texts", lambda texts: [[0.1] * EMBEDDING_DIM for _ in texts]
    )
    async with _client() as client:
        res = await client.post("/api/v1/documents/url", json={"url": "https://bees.test/"})
        assert res.status_code == 201
    assert seen == [0]
    await engine.dispose()


async def test_planning_a_mission_does_not_keep_a_connection(monkeypatch) -> None:
    from app.services import orchestrator

    seen: list[int] = []

    async def no_execution(_run_id) -> None:
        return None

    monkeypatch.setattr(orchestrator, "get_llm_client", lambda: _fake_model(seen, "no plan"))
    monkeypatch.setattr(orchestrator, "execute_run", no_execution)

    async with SessionLocal() as session:
        run = Run(goal="Compare two note-taking apps")
        session.add(run)
        await session.commit()
        run_id = run.id

    await orchestrator.plan_and_execute(run_id)

    assert len(seen) == orchestrator.PLAN_ATTEMPTS
    assert set(seen) == {0}
    # The plan is still saved afterwards, on a connection taken again for it.
    async with SessionLocal() as session:
        saved = await session.get(Run, run_id)
        assert saved.status == "running"
        assert "standard research" in saved.note
    await engine.dispose()
