"""GET /api/v1/demo-data: the two demo tables, read only, cached, never an
internal error."""

from httpx import ASGITransport, AsyncClient

from app.db import engine
from app.main import app
from app.routes import demo_data
from scripts.seed_analytics import main as seed_analytics

URL = "/api/v1/demo-data"


def _client() -> AsyncClient:
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://test")


def setup_function() -> None:
    demo_data._cache = None


async def test_both_tables_come_with_sample_rows_dates_and_plain_column_notes() -> None:
    await engine.dispose()
    await seed_analytics()
    async with _client() as client:
        res = await client.get(URL)
    assert res.status_code == 200, res.text
    sales, customers = res.json()["tables"]
    assert (sales["name"], sales["title"]) == ("analytics_sales", "Sales")
    assert sales["row_count"] == 60 and len(sales["rows"]) == 8
    assert [c["name"] for c in sales["columns"]] == [
        "id", "region", "product", "quantity", "unit_price", "sale_date",
    ]
    assert all(c["description"] for c in sales["columns"] + customers["columns"])
    assert len(sales["rows"][0]) == len(sales["columns"])
    assert sales["rows"][0][5] == sales["min_date"] == "2025-01-01"  # dates as text, prices as numbers
    assert isinstance(sales["rows"][0][4], float)
    assert sales["max_date"] > sales["min_date"]
    assert (customers["title"], customers["row_count"]) == ("Customers", 20)
    assert "no revenue" in customers["description"].lower()


async def test_signed_in_users_only() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test", headers={"Authorization": ""}
    ) as client:
        assert (await client.get(URL)).status_code == 401


async def test_the_answer_is_kept_for_ten_minutes(monkeypatch) -> None:
    calls: list[int] = []
    answer = {"tables": [{"name": "t"}]}

    async def fake_load() -> dict:
        calls.append(1)
        return answer

    monkeypatch.setattr(demo_data, "load_demo_data", fake_load)
    clock = [1000.0]
    monkeypatch.setattr(demo_data.time, "monotonic", lambda: clock[0])
    # the route's response model would reject this stand-in table: call the handler itself
    assert await demo_data.get_demo_data(user=None) is answer
    clock[0] += demo_data.CACHE_SECONDS - 1
    assert await demo_data.get_demo_data(user=None) is answer
    assert len(calls) == 1
    clock[0] += 2
    await demo_data.get_demo_data(user=None)
    assert len(calls) == 2


async def test_missing_tables_give_an_empty_list_that_is_not_remembered(monkeypatch) -> None:
    await engine.dispose()
    gone = tuple(
        demo_data._Table(
            name=f"{t.name}_gone", title=t.title, description="", date_column=t.date_column, columns=t.columns
        )
        for t in demo_data._TABLES
    )
    monkeypatch.setattr(demo_data, "_TABLES", gone)
    async with _client() as client:
        res = await client.get(URL)
    assert res.status_code == 200 and res.json() == {"tables": []}
    assert demo_data._cache is None


async def test_a_database_failure_is_an_empty_list_not_an_error_text(monkeypatch) -> None:
    def broken():
        raise RuntimeError("connect to 10.0.0.5 failed, password=hunter2")

    monkeypatch.setattr(demo_data, "_get_analytics_engine", broken)
    async with _client() as client:
        res = await client.get(URL)
    assert res.status_code == 200 and res.json() == {"tables": []}
    assert "hunter2" not in res.text
