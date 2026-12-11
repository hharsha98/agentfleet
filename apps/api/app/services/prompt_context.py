"""Tell models today's date.

Models guess the current date from their training data, so a goal such as
"the last seven days" turned into searches for a date years in the past.
Agents and planners append this one line to their prompt so anything
time-relative ("this year", "recent") is anchored to the real date.
"""

from datetime import datetime, timezone

# Fixed English names so the text never depends on the machine's locale.
_WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
_MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]  # fmt: skip


def today_line(now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    return (
        f"Today's date is {_WEEKDAYS[now.weekday()]} {now.day} {_MONTHS[now.month - 1]} "
        f'{now.year} (UTC). Use it for anything time-relative, such as "this year", '
        '"recent" or "the last seven days".'
    )


def with_today(system_prompt: str, now: datetime | None = None) -> str:
    return f"{system_prompt}\n\n{today_line(now)}"
