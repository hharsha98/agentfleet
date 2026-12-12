"""Smoke the public-demo dataset seeder.

scripts.seed_demo is what SEED_DEMO_DATA=1 runs on a Space boot. It must write
the plain starter content (workflows, eval cases, a schedule, a webhook) and
must NOT invent events: no runs, messages, eval results, or last-run stamps.
"""

from sqlalchemy import func, select

from app.db import SessionLocal, engine
from app.models import (
    EvalCase,
    EvalRun,
    Message,
    Run,
    RunTask,
    ScheduledRun,
    Webhook,
    Workflow,
)
from scripts.seed_agents import main as seed_agents
from scripts.seed_demo import MARKER, _seed


async def _count(session, model) -> int:
    return (await session.execute(select(func.count()).select_from(model))).scalar_one()


async def test_seed_demo_writes_starter_content_and_no_fake_events() -> None:
    await engine.dispose()
    await seed_agents()  # eval cases hang off the built-in clinical-research agent
    async with SessionLocal() as session:
        created = await _seed(session)
        again = await _seed(session)  # idempotent

    assert created["workflows"] >= 1
    assert created["eval_cases"] >= 1
    assert created["scheduled_runs"] == 1
    assert created["webhooks"] == 1
    assert not any(again.values())

    async with SessionLocal() as session:
        workflows = (
            (await session.execute(select(Workflow).where(Workflow.name.startswith(MARKER))))
            .scalars()
            .all()
        )
        assert len(workflows) >= 1

        schedule = (
            await session.execute(select(ScheduledRun).where(ScheduledRun.name.startswith(MARKER)))
        ).scalar_one()
        assert schedule.last_run_at is None
        webhook = (
            await session.execute(select(Webhook).where(Webhook.name.startswith(MARKER)))
        ).scalar_one()
        assert webhook.last_triggered_at is None
        assert await _count(session, EvalCase) >= 1

        # Nothing that pretends something happened.
        for model in (Run, RunTask, Message, EvalRun):
            assert await _count(session, model) == 0, model.__name__
    await engine.dispose()
