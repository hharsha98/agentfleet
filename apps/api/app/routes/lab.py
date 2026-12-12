"""Self-Improving Multi-Agent Lab routes, mounted at /api/v1/lab (see app/main.py).

The lab is global: every signed-in demo visitor sees and drives the same
champion playbook. All the logic lives in app/services/lab.py.
"""

import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.db import get_session
from app.models import User
from app.ratelimit import EXPENSIVE_SCOPE, expensive_limit, limiter
from app.services import lab as lab_service

router = APIRouter()

RECORDED_PATH = Path(__file__).resolve().parent.parent / "lab_data" / "recorded_cycle.json"


def _error(exc: lab_service.LabError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"detail": exc.detail, **exc.extra})


@router.get("/state")
async def lab_state(
    session: AsyncSession = Depends(get_session), user: User = Depends(current_user)
) -> dict:
    return await lab_service.get_state(session)


@router.post("/cycles", status_code=201)
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def start_cycle(request: Request, user: User = Depends(current_user)):
    try:
        cycle_id = await lab_service.start_cycle()
    except lab_service.LabError as exc:
        return _error(exc)
    return JSONResponse(status_code=201, content={"cycle_id": str(cycle_id)})


@router.get("/cycles/{cycle_id}")
async def get_cycle(
    cycle_id: uuid.UUID,
    after: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    cycle = await lab_service.get_cycle(session, cycle_id, after)
    if cycle is None:
        raise HTTPException(status_code=404, detail="Cycle not found")
    return cycle


@router.post("/generations/{playbook_id}/promote")
async def promote(
    playbook_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
):
    try:
        return {"champion": await lab_service.promote(session, playbook_id)}
    except lab_service.LabError as exc:
        return _error(exc)


@router.post("/generations/{playbook_id}/reject")
async def reject(
    playbook_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
):
    try:
        await lab_service.reject(session, playbook_id)
    except lab_service.LabError as exc:
        return _error(exc)
    return {"ok": True}


@router.post("/rollback")
async def rollback(
    session: AsyncSession = Depends(get_session), user: User = Depends(current_user)
):
    try:
        return {"champion": await lab_service.rollback(session)}
    except lab_service.LabError as exc:
        return _error(exc)


@router.post("/reset")
async def reset(
    session: AsyncSession = Depends(get_session), user: User = Depends(current_user)
):
    try:
        return {"champion": await lab_service.reset(session)}
    except lab_service.LabError as exc:
        return _error(exc)


@router.get("/recorded")
async def recorded(user: User = Depends(current_user)):
    if not RECORDED_PATH.is_file():
        return JSONResponse(status_code=404, content={"detail": "No recording yet"})
    return json.loads(RECORDED_PATH.read_text(encoding="utf-8"))
