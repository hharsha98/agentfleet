"""Small pure helpers around croniter, shared by the schedules API and the
scheduler. Kept free of app imports so schemas can use it without cycles."""

from datetime import datetime, timezone

from croniter import croniter


def next_fire_time(cron_expr: str, now: datetime | None = None) -> datetime | None:
    """Next fire time in UTC, or None if the cron expression is invalid."""
    try:
        base = now or datetime.now(timezone.utc)
        return croniter(cron_expr, base).get_next(datetime).replace(tzinfo=timezone.utc)
    except Exception:
        return None


def min_gap_seconds(cron_expr: str, samples: int = 6) -> float | None:
    """Smallest gap in seconds between the next `samples` fire times, or None
    if the expression is invalid."""
    try:
        it = croniter(cron_expr, datetime.now(timezone.utc))
        times = [it.get_next(datetime) for _ in range(samples)]
    except Exception:
        return None
    return min((b - a).total_seconds() for a, b in zip(times, times[1:]))
