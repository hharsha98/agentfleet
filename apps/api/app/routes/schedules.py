import uuid
from datetime import datetime, timezone

from croniter import CroniterBadCronError, croniter
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.config import get_settings
from app.db import get_session
from app.models import ScheduledRun, User
from app.ratelimit import EXPENSIVE_SCOPE, expensive_limit, limiter
from app.schemas import ScheduledRunOut
from app.services.cron_utils import min_gap_seconds
from app.services import scheduler as scheduler_module
from app.services.scheduler import fire_schedule

router = APIRouter()


def _validate_cron(expr: str) -> None:
    try:
        croniter(expr)
    except (CroniterBadCronError, ValueError) as exc:
        raise HTTPException(status_code=422, detail="Invalid cron expression") from exc


DEMO_MIN_GAP_SECONDS = 3600
DEMO_RATE_DETAIL = "On the shared demo, a schedule can run at most once an hour."


def _enforce_demo_rate(expr: str) -> None:
    """On the shared public demo, refuse crons that can fire more than hourly."""
    if not get_settings().demo_login_enabled:
        return
    gap = min_gap_seconds(expr)
    if gap is not None and gap < DEMO_MIN_GAP_SECONDS:
        raise HTTPException(status_code=422, detail=DEMO_RATE_DETAIL)


class ScheduledRunCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    goal: str = Field(min_length=1, max_length=2000)
    cron: str = Field(min_length=1, max_length=120)


class ScheduledRunUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    goal: str | None = Field(default=None, min_length=1, max_length=2000)
    cron: str | None = Field(default=None, min_length=1, max_length=120)
    enabled: bool | None = None


@router.get("/info")
async def schedules_info(user: User = Depends(current_user)) -> dict:
    """How schedules are being run here. Declared before the /{schedule_id}
    routes so "info" is never parsed as an id."""
    settings = get_settings()
    if settings.orchestrator_mode == "arq":
        runner = "arq"
    elif scheduler_module.inprocess_running:
        runner = "inprocess"
    else:
        runner = "off"
    demo = bool(settings.demo_login_enabled)
    return {
        "runner": runner,
        "checks_every_seconds": int(scheduler_module.POLL_INTERVAL_SECONDS),
        "demo": demo,
        "min_gap_seconds": DEMO_MIN_GAP_SECONDS if demo else None,
        "demo_daily_cap": settings.demo_scheduled_runs_per_day if demo else None,
        "fired_today": scheduler_module.fired_today() if runner == "inprocess" else None,
    }


@router.post("", response_model=ScheduledRunOut, status_code=201)
async def create_schedule(
    payload: ScheduledRunCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> ScheduledRun:
    _validate_cron(payload.cron)
    _enforce_demo_rate(payload.cron)
    settings = get_settings()
    if settings.demo_login_enabled:
        existing = (
            await session.execute(select(func.count()).select_from(ScheduledRun))
        ).scalar_one()
        if existing >= settings.demo_max_schedules:
            raise HTTPException(
                status_code=409,
                detail=(
                    f"This public demo already holds {settings.demo_max_schedules} schedules, "
                    "the most it keeps. Delete one first."
                ),
            )
    schedule = ScheduledRun(name=payload.name, goal=payload.goal, cron=payload.cron)
    session.add(schedule)
    await session.commit()
    await session.refresh(schedule)
    return schedule


@router.get("", response_model=list[ScheduledRunOut])
async def list_schedules(
    response: Response,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[ScheduledRun]:
    total = (await session.execute(select(func.count()).select_from(ScheduledRun))).scalar_one()
    result = await session.execute(
        select(ScheduledRun)
        .order_by(ScheduledRun.created_at.desc(), ScheduledRun.id)
        .offset(offset)
        .limit(limit)
    )
    response.headers["X-Total-Count"] = str(total)
    return list(result.scalars().all())


@router.patch("/{schedule_id}", response_model=ScheduledRunOut)
async def update_schedule(
    schedule_id: uuid.UUID,
    payload: ScheduledRunUpdate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> ScheduledRun:
    schedule = await session.get(ScheduledRun, schedule_id)
    if schedule is None:
        raise HTTPException(status_code=404, detail="Schedule not found")
    updates = payload.model_dump(exclude_unset=True)
    if "cron" in updates and updates["cron"] is not None:
        _validate_cron(updates["cron"])
        _enforce_demo_rate(updates["cron"])
    for field, value in updates.items():
        setattr(schedule, field, value)
    await session.commit()
    await session.refresh(schedule)
    return schedule


@router.post("/{schedule_id}/run", status_code=202)
@limiter.shared_limit(expensive_limit, scope=EXPENSIVE_SCOPE)
async def run_schedule_now(
    request: Request,
    schedule_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    """Start the schedule's mission right now (same path as a scheduled firing)."""
    schedule = await session.get(ScheduledRun, schedule_id)
    if schedule is None:
        raise HTTPException(status_code=404, detail="Schedule not found")
    run_id = await fire_schedule(session, schedule, datetime.now(timezone.utc))
    return {"run_id": str(run_id)}


@router.delete("/{schedule_id}")
async def delete_schedule(
    schedule_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> dict:
    schedule = await session.get(ScheduledRun, schedule_id)
    if schedule is None:
        raise HTTPException(status_code=404, detail="Schedule not found")
    await session.delete(schedule)
    await session.commit()
    return {"ok": True}
