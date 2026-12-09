"""Missions never dead-end: planning retries then falls back, an orchestrator
crash never leaves a run "running", tasks get timestamps and the run detail
endpoint exposes the new fields (note, live, started_at, ...)."""

import uuid
from types import SimpleNamespace

from httpx import ASGITransport
from sqlalchemy import select

from app.db import SessionLocal, engine
from app.main import app
from app.models import Agent, Conversation, Run, RunTask, User
from app.services import live_activity, orchestrator
from app.services.chat import _sse
from tests.conftest import RawAsyncClient, mint_token

GOOD_PLAN = (
    '{"tasks": [{"title": "Research", "description": "Find facts", "agent": "deep-research", '
    '"depends_on": [], "needs_approval": false}]}'
)


class _ScriptedClient:
    """Fake get_llm_client(): replies are served in order; an Exception is raised."""

    def __init__(self, replies: list):
        self.replies = list(replies)
        self.calls: list[list[dict]] = []
        outer = self

        class _Completions:
            async def create(self, **kwargs):
                outer.calls.append([dict(m) for m in kwargs["messages"]])
                reply = outer.replies.pop(0)
                if isinstance(reply, Exception):
                    raise reply
                return SimpleNamespace(
                    choices=[SimpleNamespace(message=SimpleNamespace(content=reply))]
                )

        self.chat = SimpleNamespace(completions=_Completions())


async def _make_user(email: str) -> uuid.UUID:
    async with SessionLocal() as session:
        user = User(email=email)
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user.id


async def _make_run(user_id: uuid.UUID | None, goal: str = "Compare agent frameworks") -> uuid.UUID:
    async with SessionLocal() as session:
        run = Run(goal=goal, user_id=user_id)
        session.add(run)
        await session.commit()
        return run.id


async def _load(run_id: uuid.UUID) -> tuple[Run, list[RunTask]]:
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        tasks = (
            (
                await session.execute(
                    select(RunTask).where(RunTask.run_id == run_id).order_by(RunTask.ordinal)
                )
            )
            .scalars()
            .all()
        )
        return run, list(tasks)


def _patch(monkeypatch, client) -> list[uuid.UUID]:
    executed: list[uuid.UUID] = []

    async def fake_execute_run(rid):
        executed.append(rid)

    monkeypatch.setattr("app.services.orchestrator.get_llm_client", lambda: client)
    monkeypatch.setattr("app.services.orchestrator.execute_run", fake_execute_run)
    return executed


# --- planning ---------------------------------------------------------------


async def test_plan_retries_with_corrective_message_then_succeeds(monkeypatch) -> None:
    await engine.dispose()
    client = _ScriptedClient(["Sure! Here is my thinking.", '{"tasks": []}', GOOD_PLAN])
    executed = _patch(monkeypatch, client)
    run_id = await _make_run(None)

    await orchestrator.plan_and_execute(run_id)

    run, tasks = await _load(run_id)
    assert run.status == "running"
    assert run.note is None  # a successful retry needs no apology
    assert [t.agent_slug for t in tasks] == ["deep-research"]
    assert executed == [run_id]
    assert len(client.calls) == 3
    assert client.calls[0][-1]["role"] == "user" and "Goal:" in client.calls[0][-1]["content"]
    assert 'non-empty "tasks" list' in client.calls[1][-1]["content"]
    assert 'non-empty "tasks" list' in client.calls[2][-1]["content"]
    messages = [e["message"] for e in live_activity.snapshot(run_id)["run"]]
    assert messages[0] == "Planning the mission…"
    assert any("trying again" in m for m in messages)
    assert messages[-1] == "Planned 1 task for 1 agent"


async def test_plan_falls_back_with_plain_note_after_three_bad_replies(monkeypatch) -> None:
    await engine.dispose()
    client = _ScriptedClient(["no json", RuntimeError("503 busy"), '{"tasks": []}'])
    executed = _patch(monkeypatch, client)
    run_id = await _make_run(None, goal="Find the best YouTube videos about LangGraph")

    await orchestrator.plan_and_execute(run_id)

    run, tasks = await _load(run_id)
    assert run.status == "running"
    assert run.note == (
        "The planner model couldn't produce a valid plan after 3 tries, so the fleet used "
        "its standard research → write → check plan."
    )
    assert [t.agent_slug for t in tasks] == ["youtube-research", "creative-writer", "fact-checker"]
    assert [t.depends_on for t in tasks] == [[], [0], [1]]
    assert all(t.needs_approval is False for t in tasks)
    assert executed == [run_id]
    assert len(client.calls) == 3


async def test_non_model_planning_failure_marks_failed_with_reason(monkeypatch) -> None:
    await engine.dispose()

    def boom():
        raise RuntimeError("database exploded")

    monkeypatch.setattr("app.services.orchestrator.get_llm_client", boom)
    executed: list = []

    async def fake_execute_run(rid):
        executed.append(rid)

    monkeypatch.setattr("app.services.orchestrator.execute_run", fake_execute_run)
    run_id = await _make_run(None)

    await orchestrator.plan_and_execute(run_id)

    run, tasks = await _load(run_id)
    assert run.status == "failed"
    assert run.note and "internal error" in run.note and "RuntimeError" in run.note
    assert tasks == [] and executed == []


async def test_planner_roster_excludes_other_users_agents(monkeypatch) -> None:
    await engine.dispose()
    me = await _make_user(f"me-{uuid.uuid4().hex[:6]}@agentfleet.test")
    other = await _make_user(f"other-{uuid.uuid4().hex[:6]}@agentfleet.test")
    async with SessionLocal() as session:
        session.add_all(
            [
                Agent(slug="mine-x", name="Mine", description="MY-SECRET-AGENT", system_prompt="x",
                      model="m", user_id=me),
                Agent(slug="theirs-x", name="Theirs", description="THEIR-SECRET-AGENT",
                      system_prompt="x", model="m", user_id=other),
            ]
        )
        await session.commit()
    client = _ScriptedClient([GOOD_PLAN])
    _patch(monkeypatch, client)
    run_id = await _make_run(me)

    await orchestrator.plan_and_execute(run_id)

    prompt = client.calls[0][0]["content"]
    assert "MY-SECRET-AGENT" in prompt and "deep-research" in prompt
    assert "THEIR-SECRET-AGENT" not in prompt


def test_fallback_plan_keyword_routing_and_missing_agents() -> None:
    slugs = {
        "deep-research", "youtube-research", "market-intelligence", "code-reviewer",
        "system-architect", "patent-scout", "creative-writer", "fact-checker", "orchestrator",
    }
    route = lambda goal: orchestrator.fallback_plan(goal, slugs)[0]["agent_slug"]  # noqa: E731
    assert route("best video on RAG") == "youtube-research"
    assert route("Who are the main competitors of Acme?") == "market-intelligence"
    assert route("Review this pull request") == "code-reviewer"
    assert route("Design a system for billing") == "system-architect"
    assert route("Prior art for a patent on batteries") == "patent-scout"
    assert route("Compare three frameworks") == "deep-research"
    plan = orchestrator.fallback_plan("anything", {"deep-research", "orchestrator"})
    assert [p["agent_slug"] for p in plan] == ["deep-research"]  # missing agents dropped
    plan = orchestrator.fallback_plan("a video", {"orchestrator", "creative-writer"})
    assert [p["agent_slug"] for p in plan] == ["orchestrator", "creative-writer"]


# --- never stuck "running" ---------------------------------------------------


async def test_execute_run_crash_marks_failed_not_stuck(monkeypatch) -> None:
    await engine.dispose()
    run_id = await _make_run(None)
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        run.status = "running"
        session.add_all(
            [
                RunTask(run_id=run_id, ordinal=0, title="a", agent_slug="deep-research",
                        status="done", result="ok"),
                RunTask(run_id=run_id, ordinal=1, title="b", agent_slug="deep-research",
                        status="todo"),
            ]
        )
        await session.commit()

    async def crashing_task(task_id, context, deadlines):
        async with SessionLocal() as session:
            t = await session.get(RunTask, task_id)
            t.status = "in_progress"  # as if it died mid-flight
            await session.commit()
        raise RuntimeError("kaboom")

    monkeypatch.setattr("app.services.orchestrator._execute_task", crashing_task)

    await orchestrator.execute_run(run_id)

    run, tasks = await _load(run_id)
    assert run.status == "done_with_issues"  # one task was already done
    assert run.note.startswith("Something went wrong inside the orchestrator: RuntimeError: kaboom")
    assert tasks[1].status == "failed" and "kaboom" in tasks[1].error
    assert tasks[1].finished_at is not None


async def test_execute_run_crash_with_nothing_done_is_failed(monkeypatch) -> None:
    await engine.dispose()
    run_id = await _make_run(None)
    async with SessionLocal() as session:
        session.add(RunTask(run_id=run_id, ordinal=0, title="a", agent_slug="deep-research"))
        await session.commit()

    async def crashing_task(task_id, context, deadlines):
        raise ValueError("nope")

    monkeypatch.setattr("app.services.orchestrator._execute_task", crashing_task)
    await orchestrator.execute_run(run_id)
    run, tasks = await _load(run_id)
    assert run.status == "failed" and "nope" in run.note
    assert tasks[0].status == "failed"


# --- timestamps, conversation ownership, activity ------------------------------


async def test_task_timestamps_conversation_owner_and_activity(monkeypatch) -> None:
    await engine.dispose()
    user_id = await _make_user(f"ts-{uuid.uuid4().hex[:6]}@agentfleet.test")
    run_id = await _make_run(user_id)
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        run.status = "running"
        session.add(RunTask(run_id=run_id, ordinal=0, title="Research", agent_slug="deep-research"))
        await session.commit()

    async def fake_stream_chat(conversation_id, prompt):
        yield _sse({"type": "tool_call", "name": "web_search", "arguments": {"query": "frameworks"}})
        yield _sse({"type": "token", "content": "answer"})
        yield _sse({"type": "done", "usage": {"tokens_in": 1, "tokens_out": 2, "cost_usd": 0.5}})

    monkeypatch.setattr("app.services.orchestrator.stream_chat", fake_stream_chat)
    await orchestrator.execute_run(run_id)

    run, tasks = await _load(run_id)
    t = tasks[0]
    assert run.status == "done" and t.status == "done"
    assert t.started_at is not None and t.finished_at is not None
    assert t.started_at <= t.finished_at
    async with SessionLocal() as session:
        convo = (
            await session.execute(
                select(Conversation).where(Conversation.title.startswith("[mission] "))
            )
        ).scalars().all()
    assert [c.user_id for c in convo] == [user_id]
    messages = [e["message"] for e in live_activity.snapshot(run_id)["tasks"][0]]
    assert messages[0] == "Started"
    assert "Searching the web for “frameworks”" in messages
    assert messages[-1].startswith("Done in ")


async def test_get_run_exposes_new_fields() -> None:
    await engine.dispose()
    email = f"api-{uuid.uuid4().hex[:6]}@agentfleet.test"
    user_id = await _make_user(email)
    run_id = await _make_run(user_id)
    async with SessionLocal() as session:
        run = await session.get(Run, run_id)
        run.status = "running"
        run.note = "Standard plan used."
        session.add(RunTask(run_id=run_id, ordinal=0, title="Research", agent_slug="deep-research",
                            status="in_progress", cost_usd=0.0123))
        await session.commit()
    live_activity.clear()
    live_activity.record(run_id, None, "phase", "Planning the mission…")
    live_activity.record(run_id, 0, "tool_call", "Reading github.com", tool="fetch_url")

    async with RawAsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Authorization": f"Bearer {mint_token(email=email)}"},
    ) as client:
        res = await client.get(f"/api/v1/runs/{run_id}")
        assert res.status_code == 200, res.text
        body = res.json()
        listing = (await client.get("/api/v1/runs")).json()

    assert body["note"] == "Standard plan used."
    assert [e["message"] for e in body["live"]] == ["Planning the mission…"]
    task = body["tasks"][0]
    assert task["agent_name"] == "Deep Research"
    assert task["cost_usd"] == 0.0123
    assert task["started_at"] is None and task["finished_at"] is None
    assert task["live"][0]["message"] == "Reading github.com"
    assert task["live"][0]["tool"] == "fetch_url"
    assert listing[0]["note"] == "Standard plan used."  # list shares the note, tasks stay out
