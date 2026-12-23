"""Eval Center routes: golden-case CRUD, running the suite, and run history.

Mounted at /api/v1/agents/{agent_id}/evals — see app/main.py.
"""

import json
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.db import free_connection, get_session
from app.models import Agent, EvalCase, EvalRun, User
from app.ownership import is_visible
from app.ratelimit import EXPENSIVE_SCOPE, expensive_limit, limiter
from app.schemas import EvalCaseCreate, EvalCaseOut, EvalRunOut, EvalRunSummaryOut
from app.services.evals import run_eval, run_red_team, stream_eval_events

router = APIRouter()


@router.get("/cases", response_model=list[EvalCaseOut])
async def list_cases(
    agent_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[EvalCase]:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    total = (
        await session.execute(
            select(func.count()).select_from(EvalCase).where(EvalCase.agent_id == agent_id)
        )
    ).scalar_one()
    result = await session.execute(
        select(EvalCase)
        .where(EvalCase.agent_id == agent_id)
        .order_by(EvalCase.created_at, EvalCase.id)
        .offset(offset)
        .limit(limit)
    )
    response.headers["X-Total-Count"] = str(total)
    return list(result.scalars().all())


@router.post("/cases", response_model=EvalCaseOut, status_code=201)
async def create_case(
    agent_id: uuid.UUID,
    payload: EvalCaseCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> EvalCase:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    case = EvalCase(
        agent_id=agent_id,
        input=payload.input,
        expected_contains=payload.expected_contains,
        forbidden_contains=payload.forbidden_contains,
        judge_rubric=payload.judge_rubric,
    )
    session.add(case)
    await session.commit()
    await session.refresh(case)
    return case


@router.delete("/cases/{case_id}")
async def delete_case(
    agent_id: uuid.UUID,
    case_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    case = await session.get(EvalCase, case_id)
    if case is None or case.agent_id != agent_id:
        raise HTTPException(status_code=404, detail="Eval case not found")
    await session.delete(case)
    await session.commit()
    return {"ok": True}


@router.post("/run", response_model=EvalRunOut)
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def run(
    request: Request,
    agent_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> EvalRun:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    # May take seconds: one LLM call per case (plus a judge call per rubric),
    # run sequentially — that's expected for a manual/CI eval gate.
    return await run_eval(session, agent_id)


@router.post("/run/stream")
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def run_stream(
    request: Request,
    agent_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> StreamingResponse:
    """Same as POST /run, but streams progress as server-sent events (same
    framing and headers as the chat stream). Failures, including an unknown
    agent, arrive as a final {"type": "error"} event rather than an HTTP error."""

    async def frames():
        async for event in stream_eval_events(agent_id, user):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

    await free_connection(session)
    return StreamingResponse(
        frames(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/red-team")
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def red_team(
    request: Request,
    agent_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    # Adversarial suite, not persisted — one LLM call per case (plus a judge
    # call where a rubric is set), same "expected to take seconds" budget as
    # the regular eval run above.
    return await run_red_team(session, agent_id)


@router.get("/runs", response_model=list[EvalRunSummaryOut])
async def list_runs(
    agent_id: uuid.UUID,
    response: Response,
    limit: int = Query(default=10, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[EvalRun]:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    total = (
        await session.execute(
            select(func.count()).select_from(EvalRun).where(EvalRun.agent_id == agent_id)
        )
    ).scalar_one()
    result = await session.execute(
        select(EvalRun)
        .where(EvalRun.agent_id == agent_id)
        .order_by(EvalRun.created_at.desc(), EvalRun.id)
        .offset(offset)
        .limit(limit)
    )
    response.headers["X-Total-Count"] = str(total)
    return list(result.scalars().all())


@router.get("/runs/{run_id}", response_model=EvalRunOut)
async def get_run(
    agent_id: uuid.UUID,
    run_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> EvalRun:
    agent = await session.get(Agent, agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    run_obj = await session.get(EvalRun, run_id)
    if run_obj is None or run_obj.agent_id != agent_id:
        raise HTTPException(status_code=404, detail="Eval run not found")
    return run_obj
