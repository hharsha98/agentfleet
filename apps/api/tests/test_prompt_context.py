from datetime import datetime, timezone

from app.services.prompt_context import today_line, with_today

NOW = datetime(2026, 12, 11, 19, 0, tzinfo=timezone.utc)
LINE = (
    "Today's date is Friday 11 December 2026 (UTC). Use it for anything "
    'time-relative, such as "this year", "recent" or "the last seven days".'
)


def test_today_line_exact():
    assert today_line(NOW) == LINE


def test_with_today_appends_line():
    assert with_today("X", NOW) == "X\n\n" + LINE


def test_other_date_formats_day_and_month():
    line = today_line(datetime(2027, 3, 1, tzinfo=timezone.utc))
    assert line.startswith("Today's date is Monday 1 March 2027 (UTC).")


def test_default_now_is_used():
    assert today_line().startswith("Today's date is ")
