"""Tests for the guided-UI API additions: in-process schedule poller (B1),
schedule next_run_at / run-now / demo rate guard (B2), webhook test trigger
(B3), document search + delete (B4), and the streaming eval run (B5).

Same single-event-loop httpx.AsyncClient + ASGITransport pattern as the other
route tests. No test calls a real model: dispatch_plan, embeddings, the agent
run and the judge are all faked.
"""

import asyncio
import json
import types
import uuid
from datetime import datetime, timezone

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text

from app import main as app_main
from app.db import SessionLocal, engine
from app.main import app
from app.models import EMBEDDING_DIM, Chunk, Document, EvalRun, Run, ScheduledRun, User, Webhook
from app.services import scheduler as scheduler_module

_VECTOR = [0.1] * EMBEDDING_DIM


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


async def _noop_dispatch(run_id) -> None:
    return None


# ---------------------------------------------------------------- B1 poller


async def test_inprocess_scheduler_starts_only_when_flag_set(monkeypatch) -> None:
    started: list[bool] = []

    async def fake_loop() -> None:
        started.append(True)
        await asyncio.sleep(60)

    monkeypatch.setattr(scheduler_module, "run_inprocess_scheduler", fake_loop)

    def settings(inprocess: bool, mode: str):
        return types.SimpleNamespace(scheduler_inprocess=inprocess, orchestrator_mode=mode)

    monkeypatch.setattr(app_main, "get_settings", lambda: settings(False, "inprocess"))
    assert app_main._start_inprocess_scheduler() is None
    monkeypatch.setattr(app_main, "get_settings", lambda: settings(True, "arq"))
    assert app_main._start_inprocess_scheduler() is None

    monkeypatch.setattr(app_main, "get_settings", lambda: settings(True, "inprocess"))
    task = app_main._start_inprocess_scheduler()
    assert task is not None
    await asyncio.sleep(0)
    assert started == [True]
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass


async def test_poll_tick_skips_when_lock_is_held(monkeypatch) -> None:
    await engine.dispose()
    calls: list[int] = []

    async def fake_poll() -> int:
        calls.append(1)
        return 3

    monkeypatch.setattr(scheduler_module, "poll_due_schedules", fake_poll)

    async with engine.connect() as other:
        got = (
            await other.execute(
                text("SELECT pg_try_advisory_lock(:k)"), {"k": scheduler_module.SCHEDULER_LOCK_KEY}
            )
        ).scalar_one()
        assert got is True
        assert await scheduler_module.poll_once_with_lock() is None
        assert calls == []
        await other.execute(
            text("SELECT pg_advisory_unlock(:k)"), {"k": scheduler_module.SCHEDULER_LOCK_KEY}
        )
        await other.commit()

    # Lock is free now: one tick polls once and releases the lock again.
    assert await scheduler_module.poll_once_with_lock() == 3
    assert calls == [1]
    assert await scheduler_module.poll_once_with_lock() == 3
    await engine.dispose()


async def test_loop_survives_errors_and_stops_on_cancel(monkeypatch) -> None:
    ticks: list[int] = []

    async def flaky_tick() -> int:
        ticks.append(1)
        if len(ticks) == 1:
            raise RuntimeError("boom")
        return 0

    monkeypatch.setattr(scheduler_module, "poll_once_with_lock", flaky_tick)
    task = asyncio.create_task(scheduler_module.run_inprocess_scheduler(interval=0.01))
    for _ in range(100):
        if len(ticks) >= 3:
            break
        await asyncio.sleep(0.01)
    assert len(ticks) >= 3  # kept going after the first tick raised
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert task.done()


# ------------------------------------------------------------- B2 schedules


async def test_schedule_next_run_at_and_run_now(monkeypatch) -> None:
    await engine.dispose()
    monkeypatch.setattr(scheduler_module, "dispatch_plan", _noop_dispatch)
    async with _client() as client:
        res = await client.post(
            "/api/v1/schedules",
            json={"name": "nightly", "goal": "Summarise the day", "cron": "0 7 * * 1"},
        )
        assert res.status_code == 201, res.text
        created = res.json()
        schedule_id = created["id"]
        nxt = datetime.fromisoformat(created["next_run_at"])
        assert nxt.tzinfo is not None and nxt > datetime.now(timezone.utc)
        assert nxt.weekday() == 0 and nxt.hour == 7

        listed = (await client.get("/api/v1/schedules")).json()
        assert (
            next(s for s in listed if s["id"] == schedule_id)["next_run_at"]
            == created["next_run_at"]
        )

        disabled = await client.patch(f"/api/v1/schedules/{schedule_id}", json={"enabled": False})
        assert disabled.json()["next_run_at"] is None

        # Run now: 202, a Run with the goal exists, last_run_at is stamped.
        run_res = await client.post(f"/api/v1/schedules/{schedule_id}/run")
        assert run_res.status_code == 202, run_res.text
        run_id = uuid.UUID(run_res.json()["run_id"])
        async with SessionLocal() as session:
            run = await session.get(Run, run_id)
            assert run is not None and run.goal == "Summarise the day"
            schedule = await session.get(ScheduledRun, uuid.UUID(schedule_id))
            assert schedule.last_run_at is not None

        missing = await client.post(f"/api/v1/schedules/{uuid.uuid4()}/run")
        assert missing.status_code == 404
    await engine.dispose()


async def test_demo_blocks_schedules_faster_than_hourly(monkeypatch) -> None:
    await engine.dispose()
    from app.routes import schedules as schedules_route

    demo = types.SimpleNamespace(
        demo_login_enabled=True, demo_max_schedules=25, demo_max_webhooks=25
    )
    monkeypatch.setattr(schedules_route, "get_settings", lambda: demo)
    async with _client() as client:
        too_fast = await client.post(
            "/api/v1/schedules", json={"name": "x", "goal": "g", "cron": "*/5 * * * *"}
        )
        assert too_fast.status_code == 422
        assert (
            too_fast.json()["detail"]
            == "On the shared demo, a schedule can run at most once an hour."
        )

        ok = await client.post(
            "/api/v1/schedules", json={"name": "x", "goal": "g", "cron": "0 * * * *"}
        )
        assert ok.status_code == 201, ok.text

        patched = await client.patch(
            f"/api/v1/schedules/{ok.json()['id']}", json={"cron": "* * * * *"}
        )
        assert patched.status_code == 422

        # Setting off: nothing changes.
        monkeypatch.setattr(
            schedules_route, "get_settings", lambda: types.SimpleNamespace(demo_login_enabled=False)
        )
        free = await client.post(
            "/api/v1/schedules", json={"name": "y", "goal": "g", "cron": "* * * * *"}
        )
        assert free.status_code == 201
    await engine.dispose()


# ------------------------------------------------------- B3 webhook test


async def test_webhook_test_trigger(monkeypatch) -> None:
    await engine.dispose()
    from app.routes import hooks as hooks_route

    monkeypatch.setattr(hooks_route, "dispatch_plan", _noop_dispatch)
    async with _client() as client:
        created = (
            await client.post(
                "/api/v1/webhooks",
                json={"name": "tickets", "goal_template": "Handle this: {payload}"},
            )
        ).json()
        hook_id = created["id"]

        custom = await client.post(f"/api/v1/webhooks/{hook_id}/test", json={"payload": "hello"})
        assert custom.status_code == 202, custom.text
        async with SessionLocal() as session:
            run = await session.get(Run, uuid.UUID(custom.json()["run_id"]))
            assert run.goal == "Handle this: hello"
            hook = await session.get(Webhook, uuid.UUID(hook_id))
            assert hook.last_triggered_at is not None

        default = await client.post(f"/api/v1/webhooks/{hook_id}/test")
        assert default.status_code == 202
        async with SessionLocal() as session:
            run = await session.get(Run, uuid.UUID(default.json()["run_id"]))
            assert run.goal.startswith("Handle this: Customer: my charging card was charged twice")

        too_long = await client.post(
            f"/api/v1/webhooks/{hook_id}/test", json={"payload": "x" * 4001}
        )
        assert too_long.status_code == 422

        missing = await client.post(f"/api/v1/webhooks/{uuid.uuid4()}/test", json={})
        assert missing.status_code == 404
    await engine.dispose()


# ----------------------------------------------------------- B4 documents


async def _user_id(email: str) -> uuid.UUID:
    async with SessionLocal() as session:
        user = (await session.execute(select(User).where(User.email == email))).scalar_one_or_none()
        if user is None:
            user = User(email=email)
            session.add(user)
            await session.commit()
            await session.refresh(user)
        return user.id


async def _make_doc(filename: str, body: str, user_id: uuid.UUID | None) -> uuid.UUID:
    async with SessionLocal() as session:
        doc = Document(filename=filename, user_id=user_id)
        session.add(doc)
        await session.flush()
        session.add(Chunk(document_id=doc.id, ordinal=2, text=body, embedding=_VECTOR))
        await session.commit()
        return doc.id


async def test_document_search_matches_tool_and_respects_ownership(monkeypatch) -> None:
    await engine.dispose()
    monkeypatch.setattr("app.services.ingest.embed_texts", lambda texts: [_VECTOR for _ in texts])
    from tests.conftest import DEFAULT_TEST_EMAIL

    me = await _user_id(DEFAULT_TEST_EMAIL)
    other = await _user_id("someone-else@agentfleet.test")
    mine_id = await _make_doc("mine.txt", "Refunds take five days.", me)
    theirs_id = await _make_doc("theirs.txt", "Secret of another tenant.", other)

    async with _client() as client:
        res = await client.post("/api/v1/documents/search", json={"query": "  refunds  ", "k": 5})
        assert res.status_code == 200, res.text
        body = res.json()
        assert isinstance(body["took_ms"], int)
        assert [r["document_id"] for r in body["results"]] == [str(mine_id)]
        hit = body["results"][0]
        assert hit["filename"] == "mine.txt" and hit["chunk_index"] == 2
        assert hit["text"] == "Refunds take five days."
        assert 0.0 <= hit["score"] <= 1.0 and hit["score"] > 0.99

        # Same data as the agent tool sees.
        from app.tools import search_documents

        tool_rows = json.loads(await search_documents("refunds", 5, me))
        assert [(r["document"], r["chunk"], r["text"]) for r in tool_rows] == [
            (hit["filename"], hit["chunk_index"], hit["text"])
        ]

        assert (
            await client.post("/api/v1/documents/search", json={"query": ""})
        ).status_code == 422
        assert (
            await client.post("/api/v1/documents/search", json={"query": "   "})
        ).status_code == 422
        assert (
            await client.post("/api/v1/documents/search", json={"query": "a", "k": 11})
        ).status_code == 422
        assert (
            await client.post("/api/v1/documents/search", json={"query": "a" * 501})
        ).status_code == 422

        # Delete: someone else's document is a 404 and survives.
        assert (await client.delete(f"/api/v1/documents/{theirs_id}")).status_code == 404
        assert (await client.delete(f"/api/v1/documents/{uuid.uuid4()}")).status_code == 404
        assert (await client.delete(f"/api/v1/documents/{mine_id}")).status_code == 204

    async with SessionLocal() as session:
        assert await session.get(Document, mine_id) is None
        assert await session.get(Document, theirs_id) is not None
        remaining = (
            await session.execute(
                select(func.count()).select_from(Chunk).where(Chunk.document_id == mine_id)
            )
        ).scalar_one()
        assert remaining == 0
    await engine.dispose()


# ------------------------------------------------------ B5 streaming eval


def _events(body: str) -> list[dict]:
    return [json.loads(line[6:]) for line in body.split("\n\n") if line.startswith("data: ")]


async def test_stream_eval_events_persist_and_error(monkeypatch) -> None:
    await engine.dispose()

    async def fake_agent(agent, input_text: str) -> str:
        return "Paris is the capital of France."

    async def fake_judge(rubric, input_text, reply, model):
        return True, "fine"

    monkeypatch.setattr("app.services.evals.run_agent_once", fake_agent)
    monkeypatch.setattr("app.services.evals.judge", fake_judge)

    async with _client() as client:
        agent = (
            await client.post(
                "/api/v1/agents",
                json={
                    "slug": "stream-eval-agent",
                    "name": "Stream Eval",
                    "description": "d",
                    "system_prompt": "p",
                    "tools": [],
                },
            )
        ).json()
        base = f"/api/v1/agents/{agent['id']}/evals"
        c1 = (
            await client.post(
                f"{base}/cases",
                json={
                    "input": "Capital of France?",
                    "expected_contains": ["paris"],
                    "forbidden_contains": ["berlin"],
                    "judge_rubric": "Be correct",
                },
            )
        ).json()
        c2 = (
            await client.post(
                f"{base}/cases",
                json={"input": "Capital of Spain?", "expected_contains": ["madrid"]},
            )
        ).json()

        res = await client.post(f"{base}/run/stream")
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("text/event-stream")
        events = _events(res.text)
        assert [e["type"] for e in events] == [
            "run_started",
            "case_started",
            "case_finished",
            "case_started",
            "case_finished",
            "run_finished",
        ]
        assert events[0]["total"] == 2
        first, second = events[2], events[4]
        assert first["case_id"] == c1["id"] and first["index"] == 0 and first["passed"] is True
        assert first["checks"] == [
            {"kind": "must_include", "text": "paris", "passed": True},
            {"kind": "must_not_include", "text": "berlin", "passed": True},
            {"kind": "judge", "text": "Be correct", "passed": True},
        ]
        assert first["output_excerpt"] == "Paris is the capital of France."
        assert isinstance(first["duration_ms"], int)
        assert second["case_id"] == c2["id"] and second["passed"] is False
        assert second["checks"] == [{"kind": "must_include", "text": "madrid", "passed": False}]
        assert events[5]["passed"] == 1 and events[5]["total"] == 2

        # Persisted exactly like POST /run.
        runs = (await client.get(f"{base}/runs")).json()
        assert [r["id"] for r in runs] == [events[5]["run_id"]]
        detail = (await client.get(f"{base}/runs/{events[5]['run_id']}")).json()
        assert detail["passed"] == 1 and detail["total"] == 2 and len(detail["results"]) == 2

        # Missing agent -> a single error event, stream ends.
        gone = await client.post(f"/api/v1/agents/{uuid.uuid4()}/evals/run/stream")
        assert gone.status_code == 200
        assert [e["type"] for e in _events(gone.text)] == ["error"]

    async with SessionLocal() as session:
        assert (await session.execute(select(func.count()).select_from(EvalRun))).scalar_one() == 1
    await engine.dispose()


# ------------------------------------------- sample (old invented seed) rows


async def test_sample_labels_and_usage_exclusion() -> None:
    from app.models import Agent, Conversation, Message
    from app.services.sample_data import SAMPLE_EVAL_RUN_ID
    from tests.conftest import DEFAULT_TEST_EMAIL

    await engine.dispose()
    me = await _user_id(DEFAULT_TEST_EMAIL)
    now = datetime.now(timezone.utc)
    async with SessionLocal() as session:
        agent = Agent(slug="sample-label-agent", name="Sample Label", description="d",
                      system_prompt="p", tools=[], model="claude-sonnet-4-5", user_id=me)
        session.add(agent)
        await session.flush()
        real_conv = Conversation(agent_id=agent.id, user_id=me, title="A real chat")
        fake_conv = Conversation(agent_id=agent.id, user_id=me, title="[demo] Invented chat")
        session.add_all([real_conv, fake_conv])
        await session.flush()
        for conv, tokens in ((real_conv, 10), (fake_conv, 1000)):
            session.add(Message(conversation_id=conv.id, role="assistant", content="hi",
                                model="claude-sonnet-4-5", tokens_in=tokens, tokens_out=0,
                                cost_usd=0.5, created_at=now))
        real_run = Run(goal="Real mission")
        fake_run = Run(goal="[demo] Invented mission")
        session.add_all([real_run, fake_run])
        session.add(EvalRun(id=SAMPLE_EVAL_RUN_ID, agent_id=agent.id, total=4, passed=3, results=[]))
        other_eval = EvalRun(agent_id=agent.id, total=1, passed=1, results=[])
        session.add(other_eval)
        await session.commit()
        ids = (real_run.id, fake_run.id, other_eval.id, agent.id)

    async with _client() as client:
        runs = {r["goal"]: r for r in (await client.get("/api/v1/runs")).json()}
        assert runs["[demo] Invented mission"]["sample"] is True
        assert runs["Real mission"]["sample"] is False
        detail = (await client.get(f"/api/v1/runs/{ids[1]}")).json()
        assert detail["sample"] is True

        base = f"/api/v1/agents/{ids[3]}/evals"
        listed = {r["id"]: r for r in (await client.get(f"{base}/runs")).json()}
        assert listed[str(SAMPLE_EVAL_RUN_ID)]["sample"] is True
        assert listed[str(ids[2])]["sample"] is False
        one = (await client.get(f"{base}/runs/{SAMPLE_EVAL_RUN_ID}")).json()
        assert one["sample"] is True

        chats = {c["title"]: c for c in (await client.get("/api/v1/conversations")).json()}
        assert chats["[demo] Invented chat"]["sample"] is True
        assert chats["A real chat"]["sample"] is False

        summary = (await client.get("/api/v1/usage/summary")).json()
        assert summary["excludes_sample_data"] is True
        assert summary["today"]["tokens"] == 10 and summary["today"]["messages"] == 1
        assert [a["tokens"] for a in summary["per_agent"]] == [10]
        daily = (await client.get("/api/v1/usage/daily?days=1")).json()
        assert daily[0]["tokens"] == 10 and daily[0]["excludes_sample_data"] is True
    await engine.dispose()


# ------------------------------------------------ demo daily cap + info


def _cfg(demo: bool, cap: int = 3, mode: str = "inprocess"):
    return types.SimpleNamespace(
        demo_login_enabled=demo,
        demo_scheduled_runs_per_day=cap,
        orchestrator_mode=mode,
    )


async def _add_schedule(name: str, cron: str = "0 * * * *") -> uuid.UUID:
    async with SessionLocal() as session:
        sched = ScheduledRun(name=name, goal=f"goal {name}", cron=cron)
        session.add(sched)
        await session.commit()
        return sched.id


async def _last_run(sid: uuid.UUID):
    async with SessionLocal() as session:
        return (await session.get(ScheduledRun, sid)).last_run_at


async def test_demo_cap_skips_and_never_catches_up(monkeypatch) -> None:
    await engine.dispose()
    scheduler_module.reset_state()
    monkeypatch.setattr(scheduler_module, "dispatch_plan", _noop_dispatch)
    monkeypatch.setattr(scheduler_module, "get_settings", lambda: _cfg(True, cap=1))
    first = await _add_schedule("first")
    second = await _add_schedule("second")

    day1 = datetime(2026, 12, 11, 10, 0, 30, tzinfo=timezone.utc)
    assert await scheduler_module.poll_due_schedules(day1) == 1  # cap of 1 reached
    fired_ids = [sid for sid in (first, second) if await _last_run(sid) is not None]
    assert len(fired_ids) == 1
    skipped = second if fired_ids[0] == first else first
    assert await _last_run(skipped) is None  # skipped one stays honest

    # Same occurrence, later tick: still not fired.
    assert await scheduler_module.poll_due_schedules(day1.replace(minute=1)) == 0
    # Date rolls over: the hourly cron's latest occurrence is now a NEW one
    # (00:00), so the counter reset lets one fire (cap is 1 per day).
    day2 = datetime(2026, 12, 12, 0, 0, 30, tzinfo=timezone.utc)
    assert await scheduler_module.poll_due_schedules(day2) == 1
    scheduler_module.reset_state()
    await engine.dispose()


async def test_skipped_occurrence_not_fired_after_rollover(monkeypatch) -> None:
    await engine.dispose()
    scheduler_module.reset_state()
    monkeypatch.setattr(scheduler_module, "dispatch_plan", _noop_dispatch)
    monkeypatch.setattr(scheduler_module, "get_settings", lambda: _cfg(True, cap=0))
    sid = await _add_schedule("late", cron="30 23 * * *")  # daily 23:30
    # Give it a stale last_run_at so the 23:30 occurrence counts as due.
    async with SessionLocal() as session:
        (await session.get(ScheduledRun, sid)).last_run_at = datetime(2026, 12, 1, tzinfo=timezone.utc)
        await session.commit()

    assert await scheduler_module.poll_due_schedules(
        datetime(2026, 12, 11, 23, 40, tzinfo=timezone.utc)
    ) == 0  # cap 0: skipped
    # After midnight the counter resets, but the 23:30 occurrence is not caught up.
    monkeypatch.setattr(scheduler_module, "get_settings", lambda: _cfg(True, cap=3))
    assert await scheduler_module.poll_due_schedules(
        datetime(2026, 12, 12, 0, 5, tzinfo=timezone.utc)
    ) == 0
    # The next occurrence (12 Dec 23:30) fires normally.
    assert await scheduler_module.poll_due_schedules(
        datetime(2026, 12, 12, 23, 35, tzinfo=timezone.utc)
    ) == 1
    scheduler_module.reset_state()
    await engine.dispose()


async def test_no_cap_outside_demo_and_run_now_ignores_cap(monkeypatch) -> None:
    await engine.dispose()
    scheduler_module.reset_state()
    monkeypatch.setattr(scheduler_module, "dispatch_plan", _noop_dispatch)
    monkeypatch.setattr(scheduler_module, "get_settings", lambda: _cfg(False, cap=1))
    ids = [await _add_schedule(f"s{i}") for i in range(3)]
    now = datetime(2026, 12, 11, 10, 0, 30, tzinfo=timezone.utc)
    assert await scheduler_module.poll_due_schedules(now) == 3  # no cap

    # Demo, cap reached: Run now still works and is not counted.
    monkeypatch.setattr(scheduler_module, "get_settings", lambda: _cfg(True, cap=1))
    before = scheduler_module.fired_today(now)
    async with _client() as client:
        res = await client.post(f"/api/v1/schedules/{ids[0]}/run")
        assert res.status_code == 202, res.text
    assert scheduler_module.fired_today(now) == before
    scheduler_module.reset_state()
    await engine.dispose()


async def test_schedules_info_shape(monkeypatch) -> None:
    await engine.dispose()
    from app.routes import schedules as schedules_route

    scheduler_module.reset_state()
    async with _client() as client:
        monkeypatch.setattr(schedules_route, "get_settings", lambda: _cfg(False))
        off = (await client.get("/api/v1/schedules/info")).json()
        assert off == {
            "runner": "off",
            "checks_every_seconds": 60,
            "demo": False,
            "min_gap_seconds": None,
            "demo_daily_cap": None,
            "fired_today": None,
        }

        scheduler_module.inprocess_running = True
        monkeypatch.setattr(schedules_route, "get_settings", lambda: _cfg(True, cap=3))
        demo = (await client.get("/api/v1/schedules/info")).json()
        assert demo == {
            "runner": "inprocess",
            "checks_every_seconds": 60,
            "demo": True,
            "min_gap_seconds": 3600,
            "demo_daily_cap": 3,
            "fired_today": 0,
        }

        monkeypatch.setattr(schedules_route, "get_settings", lambda: _cfg(False, mode="arq"))
        arq = (await client.get("/api/v1/schedules/info")).json()
        assert arq["runner"] == "arq" and arq["fired_today"] is None
    scheduler_module.reset_state()
    await engine.dispose()


async def test_loop_sets_runner_flag(monkeypatch) -> None:
    scheduler_module.reset_state()

    async def tick() -> int:
        return 0

    monkeypatch.setattr(scheduler_module, "poll_once_with_lock", tick)
    task = asyncio.create_task(scheduler_module.run_inprocess_scheduler(interval=0.01))
    await asyncio.sleep(0.05)
    assert scheduler_module.inprocess_running is True
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert scheduler_module.inprocess_running is False
