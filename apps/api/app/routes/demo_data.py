"""A peek into the two demo tables the SQL Analytics and Data Analyst agents
query (seeded by scripts/seed_analytics.py), so a page can show what is in
them before anyone asks a question. Read only, signed-in users only."""

import logging
import time
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends
from sqlalchemy import text

from app.auth import current_user
from app.models import User
from app.schemas import DemoDataOut
from app.tools import _get_analytics_engine

logger = logging.getLogger(__name__)

router = APIRouter()

CACHE_SECONDS = 10 * 60
SAMPLE_ROWS = 8


@dataclass(frozen=True)
class _Table:
    name: str
    title: str
    description: str
    date_column: str
    columns: tuple[tuple[str, str, str], ...]  # (name, type, what it means)


# The table and column names are fixed here, never taken from a request.
_TABLES = (
    _Table(
        name="analytics_sales",
        title="Sales",
        description="One row per sale. Revenue is quantity times unit price.",
        date_column="sale_date",
        columns=(
            ("id", "number", "Number of the sale"),
            ("region", "text", "Sales region: EMEA, AMER, APAC or LATAM"),
            ("product", "text", "What was sold"),
            ("quantity", "number", "How many units were sold"),
            ("unit_price", "number", "Price of one unit"),
            ("sale_date", "date", "Day of the sale"),
        ),
    ),
    _Table(
        name="analytics_customers",
        title="Customers",
        description="One row per customer. There is no revenue here, only who signed up.",
        date_column="signup_date",
        columns=(
            ("id", "number", "Number of the customer"),
            ("name", "text", "Customer name"),
            ("region", "text", "Sales region: EMEA, AMER, APAC or LATAM"),
            ("signup_date", "date", "Day the customer signed up"),
            ("plan", "text", "Plan: Free, Pro or Enterprise"),
        ),
    ),
)

_cache: tuple[float, dict] | None = None


def _cell(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


async def _describe(conn, table: _Table) -> dict | None:
    """The table's facts, or None when it does not exist (not seeded yet)."""
    exists = (
        await conn.execute(text("SELECT to_regclass(:name)"), {"name": table.name})
    ).scalar_one()
    if exists is None:
        return None
    names = ", ".join(c[0] for c in table.columns)
    stats = (
        await conn.execute(
            text(
                f"SELECT count(*), min({table.date_column}), max({table.date_column}) "
                f"FROM {table.name}"
            )
        )
    ).one()
    rows = (
        await conn.execute(
            text(f"SELECT {names} FROM {table.name} ORDER BY id LIMIT {SAMPLE_ROWS}")
        )
    ).all()
    return {
        "name": table.name,
        "title": table.title,
        "description": table.description,
        "row_count": stats[0],
        "columns": [{"name": n, "type": t, "description": d} for n, t, d in table.columns],
        "rows": [[_cell(v) for v in row] for row in rows],
        "min_date": _cell(stats[1]),
        "max_date": _cell(stats[2]),
    }


async def load_demo_data() -> dict:
    tables: list[dict] = []
    try:
        async with _get_analytics_engine().connect() as conn:
            await conn.execute(text("SET TRANSACTION READ ONLY"))
            await conn.execute(text("SET LOCAL statement_timeout = '5s'"))
            for table in _TABLES:
                described = await _describe(conn, table)
                if described is not None:
                    tables.append(described)
    except Exception:
        # Never an internal error text: the page just shows no tables.
        logger.warning("demo data could not be read", exc_info=True)
        return {"tables": []}
    return {"tables": tables}


@router.get("", response_model=DemoDataOut)
async def get_demo_data(user: User = Depends(current_user)) -> dict:
    global _cache
    now = time.monotonic()
    if _cache is not None and now - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    data = await load_demo_data()
    if data["tables"]:  # an empty answer may just mean "not seeded yet": ask again next time
        _cache = (now, data)
    return data
