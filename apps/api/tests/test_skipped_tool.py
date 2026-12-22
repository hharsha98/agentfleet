"""services/skipped_tool.py: a tool call the model wrote instead of making."""

from app.services.skipped_tool import recover_tool_call

ALLOWED = {"sql_query", "web_search"}


def test_plain_json_call_is_recovered() -> None:
    text = '{"name": "web_search", "arguments": {"query": "agents"}}'
    assert recover_tool_call(text, ALLOWED, set()) == {
        "name": "web_search",
        "arguments": {"query": "agents"},
    }


def test_parameters_and_args_keys_are_accepted() -> None:
    for key in ("parameters", "args"):
        text = f'{{"name": "sql_query", "{key}": {{"query": "select 1"}}}}'
        assert recover_tool_call(text, ALLOWED, set()) == {
            "name": "sql_query",
            "arguments": {"query": "select 1"},
        }


def test_code_fence_and_tool_call_tags_are_removed() -> None:
    call = '{"name": "web_search", "arguments": {"query": "x"}}'
    expected = {"name": "web_search", "arguments": {"query": "x"}}
    assert recover_tool_call(f"```json\n{call}\n```", ALLOWED, set()) == expected
    assert recover_tool_call(f"<tool_call>\n{call}\n</tool_call>", ALLOWED, set()) == expected
    assert recover_tool_call(f"<tool_call>{call}</tool_call>", ALLOWED, set()) == expected


def test_function_tag_is_recovered() -> None:
    text = '<function=web_search>{"query": "agents", "max_results": 3}</function>'
    assert recover_tool_call(text, ALLOWED, set()) == {
        "name": "web_search",
        "arguments": {"query": "agents", "max_results": 3},
    }


def test_a_name_followed_by_its_arguments_is_recovered() -> None:
    # Word for word what a free model answered instead of reading the page.
    text = 'fetch_url {"url": "https://example.com/blogs/single-agent-vs-multi-agent"}'
    assert recover_tool_call(text, {"web_search", "fetch_url"}, {"web_search"}) == {
        "name": "fetch_url",
        "arguments": {"url": "https://example.com/blogs/single-agent-vs-multi-agent"},
    }
    assert recover_tool_call(text, {"web_search"}, set()) is None
    assert recover_tool_call('fetch_url {"url": broken', {"fetch_url"}, set()) is None
    assert recover_tool_call('Use fetch_url {"url": "x"} for that.', {"fetch_url"}, set()) is None


def test_unknown_tool_or_bad_arguments_are_not_recovered() -> None:
    assert recover_tool_call('{"name": "rm_rf", "arguments": {}}', ALLOWED, set()) is None
    assert recover_tool_call('{"name": "web_search", "arguments": "x"}', ALLOWED, set()) is None
    assert recover_tool_call('{"name": "web_search"}', ALLOWED, set()) is None
    assert recover_tool_call('<function=rm_rf>{"a": 1}</function>', ALLOWED, set()) is None
    assert recover_tool_call("{not json", ALLOWED, set()) is None
    assert recover_tool_call("", ALLOWED, set()) is None


def test_a_json_call_inside_a_longer_answer_is_not_a_call() -> None:
    text = 'Here is the format: {"name": "web_search", "arguments": {"query": "x"}} and so on.'
    assert recover_tool_call(text, ALLOWED, set()) is None


def test_sql_block_in_a_reply_is_recovered_once() -> None:
    text = "Let's run this query:\n\n```sql\nSELECT region, SUM(amount) FROM sales GROUP BY region;\n```\nOne moment."
    assert recover_tool_call(text, ALLOWED, set()) == {
        "name": "sql_query",
        "arguments": {"query": "SELECT region, SUM(amount) FROM sales GROUP BY region;"},
    }
    assert recover_tool_call(text, ALLOWED, {"sql_query"}) is None
    assert recover_tool_call(text, {"web_search"}, set()) is None


def test_unlabelled_block_and_with_queries_count_but_other_code_does_not() -> None:
    plain = "I will run:\n```\nWITH t AS (SELECT 1 AS n) SELECT n FROM t\n```"
    assert recover_tool_call(plain, ALLOWED, set()) == {
        "name": "sql_query",
        "arguments": {"query": "WITH t AS (SELECT 1 AS n) SELECT n FROM t"},
    }
    assert recover_tool_call("```python\nSELECT = 1\n```", ALLOWED, set()) is None
    assert recover_tool_call("```sql\nDELETE FROM sales\n```", ALLOWED, set()) is None
    assert recover_tool_call("```sql\nupdate sales set a = 1\n```", ALLOWED, set()) is None
