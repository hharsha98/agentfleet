import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.auth import current_user
from app.db import get_session
from app.models import Agent, Run, RunTask, User
from app.ratelimit import EXPENSIVE_SCOPE, expensive_limit, limiter
from app.ownership import is_mutable, is_visible, visibility_clause
from app.services.sample_data import is_sample_text
from app.schemas import RunTaskStatusUpdate
from app.services import live_activity
from app.services.queue import dispatch_execute, dispatch_plan

router = APIRouter()


class RunCreate(BaseModel):
    goal: str = Field(min_length=1, max_length=2000)


# UI-5 Chunk C — drag-and-drop re-queue allowlist. Every entry re-queues the
# task by moving it back to "todo" and re-dispatching the run; anything not
# listed here (including no-op same-status "transitions") is a 409. Kept as
# a plain (from, to) set rather than a bigger state machine because every
# allowed transition happens to land on the same target status today.
ALLOWED_TASK_TRANSITIONS: set[tuple[str, str]] = {
    ("failed", "todo"),  # re-queue after a failure; clears the error
    ("review", "todo"),  # approve-equivalent (same effect as /approve)
    ("done", "todo"),  # re-run; result/usage from the prior run are kept
    # as history and get overwritten once the task finishes again.
}


def _task_dict(
    t: RunTask,
    agent_names: dict[str, str] | None = None,
    live: list | None = None,
) -> dict:
    return {
        "id": str(t.id),
        "ordinal": t.ordinal,
        "title": t.title,
        "description": t.description,
        "agent_slug": t.agent_slug,
        "depends_on": t.depends_on or [],
        "needs_approval": t.needs_approval,
        "status": t.status,
        "superseded_by": t.superseded_by,
        "result": t.result,
        "error": t.error,
        "tokens_in": t.tokens_in,
        "tokens_out": t.tokens_out,
        "latency_ms": t.latency_ms,
        "attempts": t.attempts,
        "heal_log": t.heal_log or [],
        "started_at": t.started_at.isoformat() if t.started_at else None,
        "finished_at": t.finished_at.isoformat() if t.finished_at else None,
        "cost_usd": float(t.cost_usd or 0),
        "agent_name": (agent_names or {}).get(t.agent_slug, t.agent_slug),
        "live": live or [],
    }


def _run_dict(r: Run, with_tasks: bool = False, agent_names: dict[str, str] | None = None) -> dict:
    data = {
        "id": str(r.id),
        "goal": r.goal,
        "status": r.status,
        "workflow_id": str(r.workflow_id) if r.workflow_id else None,
        "created_at": r.created_at.isoformat(),
        "note": r.note,
        "sample": is_sample_text(r.goal),
    }
    if with_tasks:
        activity = live_activity.snapshot(r.id)
        data["live"] = activity["run"]
        data["tasks"] = [
            _task_dict(t, agent_names, activity["tasks"].get(t.ordinal)) for t in r.tasks
        ]
    else:
        data["live"] = []
    return data


@router.post("", status_code=201)
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def create_run(
    request: Request,
    payload: RunCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    run = Run(goal=payload.goal, user_id=user.id)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    # Durable (arq worker) or in-process asyncio task, per ORCHESTRATOR_MODE
    # (ADR-004; see app/services/queue.py).
    await dispatch_plan(run.id)
    return _run_dict(run)


@router.get("")
async def list_runs(
    response: Response,
    limit: int = Query(default=20, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[dict]:
    visible = visibility_clause(Run, user)
    total = (
        await session.execute(select(func.count()).select_from(Run).where(visible))
    ).scalar_one()
    runs = (
        (
            await session.execute(
                select(Run)
                .where(visible)
                .order_by(Run.created_at.desc(), Run.id)
                .offset(offset)
                .limit(limit)
            )
        )
        .scalars()
        .all()
    )
    response.headers["X-Total-Count"] = str(total)
    return [_run_dict(r) for r in runs]


@router.get("/{run_id}")
async def get_run(
    run_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    run = (
        await session.execute(
            select(Run).where(Run.id == run_id).options(selectinload(Run.tasks))
        )
    ).scalar_one_or_none()
    if run is None or not is_visible(run, user):
        raise HTTPException(status_code=404, detail="Run not found")
    slugs = {t.agent_slug for t in run.tasks}
    agent_names: dict[str, str] = {}
    if slugs:
        rows = await session.execute(select(Agent.slug, Agent.name).where(Agent.slug.in_(slugs)))
        agent_names = {slug: name for slug, name in rows.all()}
    return _run_dict(run, with_tasks=True, agent_names=agent_names)


@router.post("/{run_id}/tasks/{task_id}/approve")
# Not rate-limited: approving only resumes a task parked in "review" (once;
# a second approve is a 409), inside a mission already counted at launch.
async def approve_task(
    run_id: uuid.UUID,
    task_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    run = await session.get(Run, run_id)
    if run is None or not is_visible(run, user):
        raise HTTPException(status_code=404, detail="Run not found")
    if not is_mutable(run, user):
        raise HTTPException(status_code=403, detail="Not permitted to modify this run")
    task = await session.get(RunTask, task_id)
    if task is None or task.run_id != run_id:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.status != "review":
        raise HTTPException(status_code=409, detail=f"Task is {task.status}, not review")
    task.status = "todo"
    task.needs_approval = False
    run.status = "running"
    await session.commit()
    await dispatch_execute(run_id)
    return {"ok": True}


@router.patch("/{run_id}/tasks/{task_id}")
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def update_task_status(
    request: Request,
    run_id: uuid.UUID,
    task_id: uuid.UUID,
    payload: RunTaskStatusUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    """Drag-and-drop re-queue (UI-5 Chunk C). Same ownership pattern as
    approve_task: not found/visible -> 404, visible-but-not-mutable -> 403.
    The target status is schema-validated (422 for anything not a real task
    status); whether THIS (from, to) pair is actually allowed is a 409,
    checked against ALLOWED_TASK_TRANSITIONS above."""
    run = await session.get(Run, run_id)
    if run is None or not is_visible(run, user):
        raise HTTPException(status_code=404, detail="Run not found")
    if not is_mutable(run, user):
        raise HTTPException(status_code=403, detail="Not permitted to modify this run")
    task = await session.get(RunTask, task_id)
    if task is None or task.run_id != run_id:
        raise HTTPException(status_code=404, detail="Task not found")

    from_status = task.status
    to_status = payload.status
    if (from_status, to_status) not in ALLOWED_TASK_TRANSITIONS:
        raise HTTPException(
            status_code=409, detail=f"{from_status}→{to_status} not allowed"
        )

    task.status = "todo"
    task.needs_approval = False
    if from_status == "failed":
        task.error = None
    run.status = "running"
    await session.commit()
    await dispatch_execute(run_id)
    return {"ok": True}
