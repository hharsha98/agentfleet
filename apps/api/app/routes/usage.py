"""Usage/cost dashboard routes: today's totals, per-agent breakdown, and a
daily time series. Mounted at /api/v1/usage — see app/main.py.

Message rows are the single source of truth for tokens/cost (see
models.py); everything here reads assistant-turn Message rows joined
through Conversation (and Agent for the per-agent breakdown).
"""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.costs import is_priced
from app.db import get_session
from app.models import Agent, Conversation, Message, User
from app.services.sample_data import SAMPLE_MARKER
from app.schemas import UsageDailyOut, UsagePerAgentOut, UsageSummaryOut, UsageTodayOut

router = APIRouter()


def _real_activity():
    """Messages NOT belonging to an old invented "[demo]" seed conversation."""
    sample_convs = select(Conversation.id).where(
        Conversation.title.startswith(SAMPLE_MARKER, autoescape=True)
    )
    return Message.conversation_id.not_in(sample_convs)


def _today_start_utc() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _date_start_utc(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=timezone.utc)


@router.get("/summary", response_model=UsageSummaryOut)
async def summary(
    session: AsyncSession = Depends(get_session), user: User = Depends(current_user)
) -> UsageSummaryOut:
    today_start = _today_start_utc()

    today_row = (
        await session.execute(
            select(
                func.coalesce(func.sum(Message.tokens_in + Message.tokens_out), 0),
                func.coalesce(func.sum(Message.cost_usd), 0),
                func.count(Message.id),
            )
            .where(Message.role == "assistant")
            .where(Message.created_at >= today_start)
            .where(_real_activity())
        )
    ).one()

    # Per-model message counts for today, so we can report how many of
    # today's messages came from a model app.costs doesn't recognize --
    # those rows' cost_usd is a real $0 in the sum above, but for the WRONG
    # reason (unknown, not free), so the frontend needs to know it happened.
    model_counts_today = (
        await session.execute(
            select(Message.model, func.count(Message.id))
            .where(Message.role == "assistant")
            .where(Message.created_at >= today_start)
            .where(_real_activity())
            .group_by(Message.model)
        )
    ).all()
    unpriced_messages_today = sum(
        count for model, count in model_counts_today if not is_priced(model)
    )

    today = UsageTodayOut(
        tokens=int(today_row[0]),
        cost_usd=float(today_row[1]),
        messages=int(today_row[2]),
        unpriced_messages=unpriced_messages_today,
    )

    week_start = datetime.now(timezone.utc) - timedelta(days=7)
    per_agent_rows = (
        await session.execute(
            select(
                Agent.slug,
                Agent.name,
                func.coalesce(func.sum(Message.tokens_in + Message.tokens_out), 0),
                func.coalesce(func.sum(Message.cost_usd), 0),
                func.count(Message.id),
            )
            .select_from(Message)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .join(Agent, Agent.id == Conversation.agent_id)
            .where(Message.role == "assistant")
            .where(Message.created_at >= week_start)
            .where(_real_activity())
            .group_by(Agent.id, Agent.slug, Agent.name)
            .order_by(func.sum(Message.tokens_in + Message.tokens_out).desc())
        )
    ).all()
    per_agent = [
        UsagePerAgentOut(
            agent_slug=row[0],
            agent_name=row[1],
            tokens=int(row[2]),
            cost_usd=float(row[3]),
            messages=int(row[4]),
        )
        for row in per_agent_rows
    ]

    return UsageSummaryOut(today=today, per_agent=per_agent)


@router.get("/daily", response_model=list[UsageDailyOut])
async def daily(
    days: int = Query(default=14, ge=1, le=60),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[UsageDailyOut]:
    today = datetime.now(timezone.utc).date()
    start_date = today - timedelta(days=days - 1)
    start_dt = _date_start_utc(start_date)

    rows = (
        await session.execute(
            select(
                func.date_trunc("day", Message.created_at, "UTC").label("day"),
                func.coalesce(func.sum(Message.tokens_in + Message.tokens_out), 0),
                func.coalesce(func.sum(Message.cost_usd), 0),
            )
            .where(Message.role == "assistant")
            .where(Message.created_at >= start_dt)
            .where(_real_activity())
            .group_by("day")
            .order_by("day")
        )
    ).all()

    by_date: dict[str, tuple[int, float]] = {}
    for row in rows:
        day_str = row[0].date().isoformat() if hasattr(row[0], "date") else str(row[0])[:10]
        by_date[day_str] = (int(row[1]), float(row[2]))

    result: list[UsageDailyOut] = []
    for i in range(days):
        d = (start_date + timedelta(days=i)).isoformat()
        tokens, cost = by_date.get(d, (0, 0.0))
        result.append(UsageDailyOut(date=d, tokens=tokens, cost_usd=cost))
    return result
