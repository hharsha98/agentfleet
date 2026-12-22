"""Rescue a tool call the model only wrote about.

Some models answer "Let's run this query" with the SQL in a code block, or
print a tool call as JSON text, instead of making the call. The turn then ends
with no result. `recover_tool_call` spots these replies so the runtimes can run
the tool for real, once, and let the model answer from the rows.
"""

import json
import re

_FENCE_ONLY_RE = re.compile(r"^\s*```[\w-]*\s*\n?(?P<body>.*?)\s*```\s*$", re.DOTALL)
_TAG_ONLY_RE = re.compile(r"^\s*<tool_call>\s*(?P<body>.*?)\s*</tool_call>\s*$", re.DOTALL)
_FUNCTION_RE = re.compile(
    r"^\s*<function=(?P<name>[\w.-]+)>\s*(?P<body>\{.*\})\s*</function>\s*$", re.DOTALL
)
_NAME_AND_JSON_RE = re.compile(r"^\s*(?P<name>[\w.-]+)\s*(?P<body>\{.*\})\s*$", re.DOTALL)
_CODE_BLOCK_RE = re.compile(r"```(?P<lang>[\w-]*)[ \t]*\n(?P<body>.*?)```", re.DOTALL)
_SQL_START_RE = re.compile(r"^\s*(select|with)\b", re.IGNORECASE)
_ARGUMENT_KEYS = ("arguments", "parameters", "args")


def _json_object(text: str) -> dict | None:
    try:
        value = json.loads(text)
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def _unwrapped(text: str) -> str:
    """The reply without one surrounding code fence or <tool_call> tag pair."""
    for pattern in (_TAG_ONLY_RE, _FENCE_ONLY_RE):
        match = pattern.match(text)
        if match:
            text = match["body"]
    return text.strip()


def _call_from_json(text: str, allowed: set[str]) -> dict | None:
    data = _json_object(text)
    if data is None or data.get("name") not in allowed:
        return None
    for key in _ARGUMENT_KEYS:
        if isinstance(data.get(key), dict):
            return {"name": data["name"], "arguments": data[key]}
    return None


def _call_from_name_and_json(text: str, allowed: set[str]) -> dict | None:
    """`<function=fetch_url>{"url": "..."}</function>`, or just `fetch_url {"url": "..."}`."""
    match = _FUNCTION_RE.match(text) or _NAME_AND_JSON_RE.match(text)
    arguments = _json_object(match["body"]) if match else None
    if match is None or arguments is None or match["name"] not in allowed:
        return None
    return {"name": match["name"], "arguments": arguments}


def _call_from_sql_block(text: str) -> dict | None:
    for block in _CODE_BLOCK_RE.finditer(text):
        if block["lang"].lower() in ("", "sql") and _SQL_START_RE.match(block["body"]):
            return {"name": "sql_query", "arguments": {"query": block["body"].strip()}}
    return None


def recover_tool_call(text: str, allowed: set[str], already_called: set[str]) -> dict | None:
    """`{"name", "arguments"}` when `text` is a call the model wrote instead of
    making, else None. `allowed` are the tool names the agent really has;
    `already_called` the ones this turn used (a SQL block is only rescued when
    `sql_query` has not run yet, so a model that writes SQL after seeing rows
    is simply answering)."""
    if not text or not text.strip():
        return None
    body = _unwrapped(text)
    found = _call_from_json(body, allowed) or _call_from_name_and_json(body, allowed)
    if found:
        return found
    if "sql_query" in allowed and "sql_query" not in already_called:
        return _call_from_sql_block(text)
    return None
