"""Fires due ScheduledRuns: the arq worker's per-minute cron job (see
app/worker.py's WorkerSettings.cron_jobs) calls poll_due_schedules(), which
creates a Run for each schedule whose cron expression has a fire time in
the window since it last ran, then dispatches it exactly like a
user-created Run (app/services/queue.py's dispatch_plan).

Schedules fire from the arq worker (ORCHESTRATOR_MODE=arq) or, when
SCHEDULER_INPROCESS=1 and the mode is not arq, from run_inprocess_scheduler()
below: a background task in the API process that polls every 60 s under a
Postgres advisory lock, so two API processes sharing one database never fire
the same schedule twice.
"""

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone

from croniter import croniter
from sqlalchemy import select, text

from app import db as app_db
from app.config import get_settings
from app.db import SessionLocal
from app.models import Run, ScheduledRun
from app.services.queue import dispatch_plan

logger = logging.getLogger(__name__)

# First-run grace window: if a schedule has never fired (last_run_at is
# None), treat it as due only if its most recent scheduled fire time falls
# within the last FIRST_RUN_GRACE_SECONDS. This avoids two failure modes:
# firing immediately on every schedule the instant it's created (surprising
# if you create a "daily at 9am" schedule at 2pm), while also not silently
# skipping a schedule created right at its fire minute just because the
# poller's tick lands a few seconds later than the cron boundary.
FIRST_RUN_GRACE_SECONDS = 120

# Fixed key for the Postgres advisory lock that serialises schedule polling
# across API processes (arbitrary, just must stay constant).
SCHEDULER_LOCK_KEY = 7_340_120_251_211
POLL_INTERVAL_SECONDS = 60.0

# Demo daily cap bookkeeping. IN-MEMORY ONLY: it resets when the process
# restarts (a restart can therefore allow a few extra runs that day), which
# is acceptable for a demo guard. Only runs fired by the poller are counted;
# "Run now" never is.
_fired_date = None  # UTC date the counter below belongs to
_fired_count = 0
_skipped: dict[uuid.UUID, datetime] = {}  # schedule id -> occurrence skipped by the cap
# True while this process's in-process poll loop is running (for /schedules/info).
inprocess_running = False


def _roll_counter(now: datetime) -> None:
    global _fired_date, _fired_count
    if _fired_date != now.date():
        _fired_date, _fired_count = now.date(), 0


def fired_today(now: datetime | None = None) -> int:
    """Runs the poller fired in this process today (UTC)."""
    now = _as_utc(now) or datetime.now(timezone.utc)
    _roll_counter(now)
    return _fired_count


def reset_state() -> None:
    """Forget cap bookkeeping (used by tests)."""
    global _fired_date, _fired_count, inprocess_running
    _fired_date, _fired_count, inprocess_running = None, 0, False
    _skipped.clear()


def _as_utc(dt: datetime | None) -> datetime | None:
    """Normalize a datetime to timezone-aware UTC (Postgres can hand back
    naive datetimes depending on driver/column config; croniter needs
    consistent tz-awareness to compare against `now`)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def latest_fire_time(cron_expr: str, now: datetime) -> datetime:
    """Most recent scheduled fire time at or before `now` (UTC)."""
    return croniter(cron_expr, _as_utc(now)).get_prev(datetime).replace(tzinfo=timezone.utc)


def is_due(cron_expr: str, last_run_at: datetime | None, now: datetime) -> bool:
    """True iff there is a scheduled fire time in the window (last_run_at, now].

    - last_run_at set: due if the most recent fire time at-or-before `now`
      is strictly after last_run_at (i.e. a fire happened since we last ran).
    - last_run_at is None (schedule never fired): due only if that most
      recent fire time is within FIRST_RUN_GRACE_SECONDS of `now` — see
      module docstring for why.
    """
    now = _as_utc(now)
    last_run_at = _as_utc(last_run_at)
    prev_fire = latest_fire_time(cron_expr, now)
    if last_run_at is None:
        return now - prev_fire <= timedelta(seconds=FIRST_RUN_GRACE_SECONDS)
    return prev_fire > last_run_at


async def fire_schedule(session, schedule: ScheduledRun, now: datetime) -> uuid.UUID:
    """Start a mission for the schedule's goal right now (the same path a
    scheduled firing uses) and stamp last_run_at. Returns the new run id."""
    run = Run(goal=schedule.goal)
    session.add(run)
    await session.commit()
    await session.refresh(run)
    await dispatch_plan(run.id)
    schedule.last_run_at = now
    await session.commit()
    return run.id


async def poll_due_schedules(now: datetime | None = None) -> int:
    """Check every enabled schedule; fire (create + dispatch a Run) each
    due one. Returns the number fired. One bad cron expression or dispatch
    failure is logged and skipped — it never blocks the rest of the batch.
    """
    global _fired_count
    now = _as_utc(now) or datetime.now(timezone.utc)
    settings = get_settings()
    capped = settings.demo_login_enabled
    cap = settings.demo_scheduled_runs_per_day
    _roll_counter(now)
    fired = 0
    async with SessionLocal() as session:
        schedules = (
            (await session.execute(select(ScheduledRun).where(ScheduledRun.enabled == True)))  # noqa: E712
            .scalars()
            .all()
        )
        for schedule in schedules:
            try:
                if not is_due(schedule.cron, schedule.last_run_at, now):
                    continue
                if capped:
                    prev_fire = latest_fire_time(schedule.cron, now)
                    if _skipped.get(schedule.id) == prev_fire:
                        continue  # already skipped this occurrence; never catch it up
                    if _fired_count >= cap:
                        _skipped[schedule.id] = prev_fire
                        logger.info(
                            "scheduled_run %s skipped: demo cap of %d runs/day reached "
                            "(occurrence %s)",
                            schedule.id,
                            cap,
                            prev_fire.isoformat(),
                        )
                        continue
                run_id = await fire_schedule(session, schedule, now)
                _fired_count += 1
                fired += 1
                logger.info("scheduled_run %s fired run %s", schedule.id, run_id)
            except Exception:
                logger.exception("failed to process scheduled_run %s", schedule.id)
                await session.rollback()
    return fired


async def poll_once_with_lock() -> int | None:
    """One poller tick: take the advisory lock on a dedicated connection, poll,
    release. Returns the number fired, or None if another process held the lock."""
    async with app_db.engine.connect() as conn:
        got = (
            await conn.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": SCHEDULER_LOCK_KEY})
        ).scalar_one()
        if not got:
            logger.debug("scheduler: another process holds the lock; skipping this tick")
            return None
        try:
            return await poll_due_schedules()
        finally:
            await conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": SCHEDULER_LOCK_KEY})
            await conn.commit()


async def run_inprocess_scheduler(interval: float = POLL_INTERVAL_SECONDS) -> None:
    """Background loop for lifespan: tick every `interval` seconds, forever.
    Exceptions are logged and never end the loop; cancellation ends it."""
    global inprocess_running
    logger.info("in-process scheduler started (every %.0fs)", interval)
    inprocess_running = True
    try:
        while True:
            try:
                await poll_once_with_lock()
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("in-process scheduler tick failed")
            await asyncio.sleep(interval)
    finally:
        inprocess_running = False
