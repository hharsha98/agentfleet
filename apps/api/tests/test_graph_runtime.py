"""Unit tests for the pure, LLM-free pieces of the LangGraph runtime
(services/graph_runtime.py): the conditional-routing function and the
tool-spec assembly. Deliberately does NOT run a live graph against a model
provider — that's covered by a manual smoke test, not CI.
"""

from langchain_core.messages import AIMessage
from langgraph.graph import END

from app.services.graph_runtime import route_after_model, tool_specs_for_agent
from app.tools import TOOLS


def test_route_after_model_with_tool_calls_goes_to_tools() -> None:
    state = {
        "messages": [
            AIMessage(
                content="",
                tool_calls=[{"name": "web_search", "args": {"query": "x"}, "id": "call_1"}],
            )
        ]
    }
    assert route_after_model(state) == "tools"


def test_route_after_model_without_tool_calls_goes_to_end() -> None:
    state = {"messages": [AIMessage(content="final answer")]}
    assert route_after_model(state) == END


def test_route_after_model_empty_tool_calls_list_goes_to_end() -> None:
    # Some providers send an explicit empty list rather than omitting the
    # field entirely — must not be mistaken for "has tool calls".
    state = {"messages": [AIMessage(content="", tool_calls=[])]}
    assert route_after_model(state) == END


def test_tool_specs_for_agent_merges_builtin_and_mcp() -> None:
    mcp_specs = [
        {
            "type": "function",
            "function": {"name": "mcp_search_lookup", "description": "", "parameters": {}},
        }
    ]
    specs = tool_specs_for_agent(["web_search"], mcp_specs)
    assert specs == [TOOLS["web_search"]["spec"], mcp_specs[0]]


def test_tool_specs_for_agent_filters_unknown_and_handles_empty() -> None:
    assert tool_specs_for_agent(["not_a_tool"], []) == []
    assert tool_specs_for_agent([], []) == []
    assert tool_specs_for_agent(None, []) == []


# --- end-to-end through stream_chat_graph with a fake chat model ------------------
#
# The fake replaces langchain's ChatOpenAI inside graph_runtime, so the real
# graph, recursion limit, salvage path, failover and persistence all run
# without a network or a real model.

import json  # noqa: E402
import uuid  # noqa: E402

import httpx  # noqa: E402
import openai  # noqa: E402
from langchain_core.messages import AIMessageChunk  # noqa: E402
from langgraph.checkpoint.memory import MemorySaver  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.models import Agent, Conversation, Message  # noqa: E402
from app.services import graph_runtime  # noqa: E402


def _503() -> openai.APIStatusError:
    response = httpx.Response(503, request=httpx.Request("POST", "http://router.test"))
    return openai.APIStatusError("Maximum combo retry limit reached", response=response, body=None)


class _FakeChat:
    """Stand-in for ChatOpenAI. `behaviours[model]` is a callable(call_no) ->
    AIMessage (or raises). `stream_text` is what astream() (the salvage path)
    streams back."""

    behaviours: dict = {}
    stream_text = "Here is my best final answer."
    constructed: list = []

    def __init__(self, model: str, **kwargs) -> None:
        self.model = model
        self.calls = 0
        type(self).constructed.append(model)

    def bind_tools(self, specs):
        return self

    async def ainvoke(self, messages):
        self.calls += 1
        return type(self).behaviours[self.model](self.calls)

    async def astream(self, messages):
        yield AIMessageChunk(content=type(self).stream_text)
        yield AIMessageChunk(
            content="", usage_metadata={"input_tokens": 12, "output_tokens": 7, "total_tokens": 19}
        )


def _tool_call_forever(call_no: int):
    return AIMessage(
        content="",
        tool_calls=[{"name": "web_search", "args": {"query": f"q{call_no}"}, "id": f"c{call_no}"}],
    )


async def _agent_and_conversation(
    model: str, tools: list[str] | None = None
) -> tuple[uuid.UUID, uuid.UUID]:
    async with SessionLocal() as session:
        agent = Agent(
            slug=f"graph-test-{uuid.uuid4().hex[:8]}",
            name="Graph Test Agent",
            description="Created by test_graph_runtime.py",
            system_prompt="You are a test agent.",
            model=model,
            tools=tools or ["web_search"],
        )
        session.add(agent)
        await session.commit()
        conversation = Conversation(agent_id=agent.id, title="graph test")
        session.add(conversation)
        await session.commit()
        return agent.id, conversation.id


async def _cleanup_agent(agent_id: uuid.UUID) -> None:
    async with SessionLocal() as session:
        agent = await session.get(Agent, agent_id)
        if agent:
            await session.delete(agent)
        await session.commit()
    await engine.dispose()


async def _assistant_rows(conversation_id: uuid.UUID) -> list[Message]:
    async with SessionLocal() as session:
        return list(
            (
                await session.execute(
                    select(Message).where(
                        Message.conversation_id == conversation_id, Message.role == "assistant"
                    )
                )
            )
            .scalars()
            .all()
        )


def _patch_runtime(monkeypatch, behaviours: dict) -> None:
    _FakeChat.behaviours = behaviours
    _FakeChat.constructed = []

    async def _saver():
        return MemorySaver()

    async def _fake_tool(name, args, user_id=None):
        # NUL bytes appear in scraped pages and used to make the save fail.
        return f"found something about {args.get('query')}\x00 end"

    monkeypatch.setattr(graph_runtime, "ChatOpenAI", _FakeChat)
    monkeypatch.setattr(graph_runtime, "get_checkpointer", _saver)
    monkeypatch.setattr(graph_runtime, "run_tool", _fake_tool)


async def _frames(conversation_id: uuid.UUID, text: str = "hi") -> list[dict]:
    return [json.loads(f[6:]) async for f in graph_runtime.stream_chat_graph(conversation_id, text)]


async def test_salvage_after_recursion_limit_persists_the_assistant_message(monkeypatch) -> None:
    """Regression (9 Dec): the tool loop hit the recursion limit, the user saw
    a salvaged answer, but only the user message was saved."""
    monkeypatch.setattr(get_settings(), "llm_model_chain", "")
    _patch_runtime(monkeypatch, {"plain-model": _tool_call_forever})
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("plain-model")
    try:
        frames = await _frames(conversation_id)
        types = [f["type"] for f in frames]
        assert "tool_call" in types
        tokens = "".join(f["content"] for f in frames if f["type"] == "token")
        assert tokens == "Here is my best final answer."
        assert frames[-1]["type"] == "done"
        assert frames[-1]["model"] == "plain-model"

        rows = await _assistant_rows(conversation_id)
        assert len(rows) == 1, "the salvaged answer must be saved as an assistant message"
        row = rows[0]
        assert row.content == "Here is my best final answer."
        assert row.model == "plain-model"
        assert row.tool_calls and row.tool_calls[0]["name"] == "web_search"
        assert "\x00" not in json.dumps(row.tool_calls)
        assert (row.tokens_in, row.tokens_out) == (12, 7)
        assert row.latency_ms is not None
    finally:
        await _cleanup_agent(agent_id)


async def test_graph_fails_over_and_reports_the_model_that_answered(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "model/a,model/b")
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)

    def _a(call_no):
        raise _503()

    _patch_runtime(
        monkeypatch,
        {"model/a": _a, "model/b": lambda n: AIMessage(content="answer from b")},
    )
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("auto/best-chat")
    try:
        frames = await _frames(conversation_id)
        notices = [f for f in frames if f["type"] == "notice"]
        assert len(notices) == 1
        assert notices[0]["kind"] == "model_switch"
        assert (notices[0]["attempt"], notices[0]["of"]) == (2, 2)
        assert notices[0]["model_label"] == "b"
        assert "a is busy (503)" in notices[0]["message"]
        # The alias was never built into a model: only the chain was.
        assert _FakeChat.constructed == ["model/a", "model/b"]
        assert frames[-1]["type"] == "done"
        assert frames[-1]["model"] == "model/b"
        assert frames[-1]["model_label"] == "b"
    finally:
        await _cleanup_agent(agent_id)


async def test_graph_all_models_busy_is_a_plain_english_error(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "model/a,model/b")
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)

    def _busy(call_no):
        raise _503()

    _patch_runtime(monkeypatch, {"model/a": _busy, "model/b": _busy})
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("auto/best-chat")
    try:
        frames = await _frames(conversation_id)
        assert frames[-1]["type"] == "error"
        assert frames[-1]["message"].startswith("All 2 free AI models are busy or out of quota")
        assert not any(f["type"] == "done" for f in frames)
    finally:
        await _cleanup_agent(agent_id)


async def test_graph_empty_answer_moves_to_the_next_model(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "model/a,model/b")
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)
    _patch_runtime(
        monkeypatch,
        {
            "model/a": lambda n: AIMessage(content=""),
            "model/b": lambda n: AIMessage(content="real answer"),
        },
    )
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("auto/best-chat")
    try:
        frames = await _frames(conversation_id)
        notice = next(f for f in frames if f["type"] == "notice")
        assert "returned an empty answer" in notice["message"]
        assert frames[-1]["model"] == "model/b"
    finally:
        await _cleanup_agent(agent_id)


async def test_persist_retries_on_a_fresh_session_when_the_first_commit_fails() -> None:
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("m")
    try:

        class _BrokenSession:
            def add(self, row):
                pass

            async def commit(self):
                raise RuntimeError("session is in a failed state")

            async def rollback(self):
                pass

        ok = await graph_runtime._persist_assistant_turn(
            _BrokenSession(),
            conversation_id,
            content="kept",
            tool_log=[{"name": "t", "arguments": {}, "result_preview": "r"}],
            model="m",
            tokens_in=1,
            tokens_out=2,
            latency_ms=3,
        )
        assert ok is True
        rows = await _assistant_rows(conversation_id)
        assert [r.content for r in rows] == ["kept"]
    finally:
        await _cleanup_agent(agent_id)


# --- streamed usage (graph runtime) and the output cap ---------------------------------


def test_chatopenai_subclass_counts_only_the_final_usage_chunk() -> None:
    """Chunks as OmniRoute streams them: usage on every chunk, the true total
    (41 in / 9 out) only on the final empty-choices chunk."""
    from langchain_core.messages import AIMessageChunk

    model = graph_runtime.FinalUsageChatOpenAI(model="m", api_key="x", base_url="http://x/v1")

    def _chunk(content, usage, choices=True):
        return {
            "id": "c",
            "choices": [{"index": 0, "delta": {"content": content}}] if choices else [],
            "usage": usage,
        }

    stream = [
        _chunk("", {"prompt_tokens": 41, "completion_tokens": 0, "total_tokens": 41}),
        _chunk("Hel", {"prompt_tokens": 95, "completion_tokens": 1, "total_tokens": 96}),
        _chunk("lo", {"prompt_tokens": 95, "completion_tokens": 3, "total_tokens": 98}),
        _chunk("!", {"prompt_tokens": 95, "completion_tokens": 3, "total_tokens": 98}),
        _chunk("", {"prompt_tokens": 95, "completion_tokens": 2, "total_tokens": 97}),
        _chunk("", {"prompt_tokens": 95, "completion_tokens": 0, "total_tokens": 95}),
        _chunk(
            None, {"prompt_tokens": 41, "completion_tokens": 9, "total_tokens": 50}, choices=False
        ),
    ]
    total_in = total_out = 0
    merged = None
    for raw in stream:
        gen = model._convert_chunk_to_generation_chunk(raw, AIMessageChunk, {})
        usage = gen.message.usage_metadata
        if usage:
            total_in += usage["input_tokens"]
            total_out += usage["output_tokens"]
        merged = gen.message if merged is None else merged + gen.message
    assert (total_in, total_out) == (41, 9)
    # Merging the chunks (what langchain does for the full message) agrees.
    assert (merged.usage_metadata["input_tokens"], merged.usage_metadata["output_tokens"]) == (
        41,
        9,
    )
    assert merged.content == "Hello!"


async def test_graph_builds_chat_models_with_the_output_cap(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "")
    monkeypatch.setattr(settings, "llm_max_output_tokens", 1234)
    seen: list[dict] = []

    class _Spy(_FakeChat):
        def __init__(self, model: str, **kwargs) -> None:
            seen.append(kwargs)
            super().__init__(model, **kwargs)

    _patch_runtime(monkeypatch, {"plain-model": lambda n: AIMessage(content="hi")})
    monkeypatch.setattr(graph_runtime, "ChatOpenAI", _Spy)
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("plain-model")
    try:
        await _frames(conversation_id)
        assert seen and all(kw["max_tokens"] == 1234 for kw in seen)
    finally:
        await _cleanup_agent(agent_id)


async def test_graph_keeps_every_number_for_a_lossy_streaming_router(monkeypatch) -> None:
    """End to end through the real graph and a real ChatOpenAI against a fake
    HTTP router: for a cloudflare-ai/ model the request is NOT a stream, the
    whole answer (digits included) reaches the `token` events, and usage is
    the single 50/20 of that one call."""
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "")
    monkeypatch.setattr(settings, "llm_destream_prefixes", "cloudflare-ai/")
    seen_bodies: list[dict] = []

    def _router(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen_bodies.append(body)
        return httpx.Response(
            200,
            json={
                "id": "chatcmpl-1",
                "object": "chat.completion",
                "created": 1700000000,
                "model": body["model"],
                "choices": [
                    {
                        "index": 0,
                        "finish_reason": "stop",
                        "message": {
                            "role": "assistant",
                            "content": "Prices rose 12 percent to 49 euros in 2026; 3 of 7 grew.",
                        },
                    }
                ],
                "usage": {"prompt_tokens": 50, "completion_tokens": 20, "total_tokens": 70},
            },
        )

    http_client = httpx.AsyncClient(transport=httpx.MockTransport(_router))

    def _real_chat(**kwargs):
        return graph_runtime.FinalUsageChatOpenAI(http_async_client=http_client, **kwargs)

    async def _saver():
        return MemorySaver()

    monkeypatch.setattr(graph_runtime, "ChatOpenAI", _real_chat)
    monkeypatch.setattr(graph_runtime, "get_checkpointer", _saver)
    monkeypatch.setattr(settings, "free_llm_base_url", "http://router.test/v1")
    monkeypatch.setattr(settings, "free_llm_key", "test-key-not-real")
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("cloudflare-ai/@cf/meta/llama-x")
    try:
        frames = await _frames(conversation_id)
        text = "".join(f["content"] for f in frames if f["type"] == "token")
        assert text == "Prices rose 12 percent to 49 euros in 2026; 3 of 7 grew."
        assert seen_bodies and not seen_bodies[0].get("stream")
        assert frames[-1]["type"] == "done"
        assert (frames[-1]["usage"]["tokens_in"], frames[-1]["usage"]["tokens_out"]) == (50, 20)
        rows = await _assistant_rows(conversation_id)
        assert rows[0].content == text
    finally:
        await _cleanup_agent(agent_id)


# --- null assistant content, tool loops without salvage, hardened salvage ---------------


def test_graph_payload_sends_empty_string_for_assistant_tool_call_content() -> None:
    from langchain_core.messages import HumanMessage, ToolMessage

    model = graph_runtime.FinalUsageChatOpenAI(model="m", api_key="x", base_url="http://x/v1")
    payload = model._get_request_payload(
        [
            HumanMessage(content="find"),
            AIMessage(
                content="",
                tool_calls=[{"name": "web_search", "args": {"query": "q"}, "id": "c1"}],
            ),
            ToolMessage(content="result", tool_call_id="c1"),
        ]
    )
    assistant = [m for m in payload["messages"] if m["role"] == "assistant"]
    assert assistant[0]["tool_calls"] and assistant[0]["content"] == ""


async def test_two_round_tool_loop_finishes_without_salvage(monkeypatch) -> None:
    """Round 1: the model calls a tool. Round 2 (after the tool result) must
    be accepted by the router: the assistant tool-call message goes out with
    "" not null. The router here answers 400 to null, like Cloudflare."""
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "")
    monkeypatch.setattr(settings, "llm_destream_prefixes", "cloudflare-ai/")
    bodies: list[dict] = []

    def _router(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        bodies.append(body)
        for m in body["messages"]:
            if m["role"] == "assistant" and m.get("content") is None:
                return httpx.Response(
                    400, json={"error": {"message": "Type mismatch of '/messages/2/content'"}}
                )
        has_tool_result = any(m["role"] == "tool" for m in body["messages"])
        message = (
            {"role": "assistant", "content": "Found 3 videos: A, B, C."}
            if has_tool_result
            else {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "c1",
                        "type": "function",
                        "function": {"name": "web_search", "arguments": '{"query": "q"}'},
                    }
                ],
            }
        )
        return httpx.Response(
            200,
            json={
                "id": "x",
                "object": "chat.completion",
                "created": 1,
                "model": body["model"],
                "choices": [
                    {
                        "index": 0,
                        "finish_reason": "stop" if has_tool_result else "tool_calls",
                        "message": message,
                    }
                ],
                "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
            },
        )

    http_client = httpx.AsyncClient(transport=httpx.MockTransport(_router))

    async def _saver():
        return MemorySaver()

    async def _tool(name, args, user_id=None):
        return "3 results"

    monkeypatch.setattr(
        graph_runtime,
        "ChatOpenAI",
        lambda **kw: graph_runtime.FinalUsageChatOpenAI(http_async_client=http_client, **kw),
    )
    monkeypatch.setattr(graph_runtime, "get_checkpointer", _saver)
    monkeypatch.setattr(graph_runtime, "run_tool", _tool)
    monkeypatch.setattr(settings, "free_llm_base_url", "http://router.test/v1")
    monkeypatch.setattr(settings, "free_llm_key", "test-key-not-real")
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("cloudflare-ai/@cf/meta/llama-x")
    try:
        frames = await _frames(conversation_id)
        assert [f["type"] for f in frames if f["type"] in ("tool_call", "tool_result")] == [
            "tool_call",
            "tool_result",
        ]
        assert "".join(f["content"] for f in frames if f["type"] == "token") == (
            "Found 3 videos: A, B, C."
        )
        assert frames[-1]["type"] == "done"
        assert len(bodies) == 2, "no third (salvage) call"
        assert all(f["type"] != "error" for f in frames)
    finally:
        await _cleanup_agent(agent_id)


class _CapturingSalvageChat:
    captured: list = []
    answer = "Real answer."

    def __init__(self, model: str, **kwargs) -> None:
        pass

    async def astream(self, messages):
        type(self).captured.append(list(messages))
        yield AIMessageChunk(content=type(self).answer)


async def _run_salvage(monkeypatch, answer: str) -> tuple[list, list[dict]]:
    _CapturingSalvageChat.captured = []
    _CapturingSalvageChat.answer = answer
    monkeypatch.setattr(graph_runtime, "ChatOpenAI", _CapturingSalvageChat)
    events = [
        e
        async for e in graph_runtime._salvage_final_answer(
            candidates=["m"],
            base_url="http://x",
            api_key="k",
            temperature=0.1,
            system_prompt="You are a YouTube researcher.",
            user_text="Find LangGraph videos",
            findings_texts=["[youtube_search {}]\nTitle A https://youtu.be/aaa"],
        )
    ]
    return _CapturingSalvageChat.captured[0], events


async def test_salvage_messages_have_rules_in_system_and_notes_on_the_user_turn(
    monkeypatch,
) -> None:
    from langchain_core.messages import HumanMessage as _H
    from langchain_core.messages import SystemMessage as _S

    messages, _ = await _run_salvage(monkeypatch, "Real answer.")
    assert [type(m) for m in messages] == [_S, _H], "no trailing system message"
    assert messages[0].content.startswith("You are a YouTube researcher.")
    assert "never invent" in messages[0].content.lower()
    assert messages[1].content.startswith("Find LangGraph videos")
    assert "Research notes:" in messages[1].content and "Title A" in messages[1].content


async def test_salvage_echo_guard_trims_and_falls_back(monkeypatch) -> None:
    _, events = await _run_salvage(
        monkeypatch, "Here you go.\n\nTool access for this turn is finished. Using ONLY ..."
    )
    tokens = [e["content"] for e in events if e["kind"] == "token"]
    assert tokens == ["Here you go."]
    _, events = await _run_salvage(
        monkeypatch, "Tool access for this turn is finished.\nResearch notes:\n[x]"
    )
    tokens = [e["content"] for e in events if e["kind"] == "token"]
    assert tokens == [
        "I couldn't finish the research this time. Please try again or simplify the request."
    ]


class _SilentSalvageChat:
    calls: list = []

    def __init__(self, model: str, **kwargs) -> None:
        type(self).calls.append((model, kwargs.get("max_tokens")))

    async def astream(self, messages):
        for _ in ():
            yield AIMessageChunk(content="")


async def test_salvage_skips_models_whose_daily_allowance_is_used_up(monkeypatch) -> None:
    from app.llm_resilience import (
        SALVAGE_FALLBACK,
        SALVAGE_REASONING_TOKENS,
        note_model_failure,
    )

    llama = "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast"
    mistral = "cloudflare-ai/@cf/mistralai/mistral-small-3.1-24b-instruct"
    nemotron = "openrouter/nvidia/nemotron-3.5-lightning:free"
    request = httpx.Request("POST", "http://omniroute.test/v1/chat/completions")
    refusal = openai.APIStatusError(
        "AiError: you have used up your daily free allocation of 10,000 neurons",
        response=httpx.Response(429, request=request),
        body=None,
    )
    note_model_failure(llama, "rate-limited (429)", refusal)
    _SilentSalvageChat.calls = []
    monkeypatch.setattr(graph_runtime, "ChatOpenAI", _SilentSalvageChat)
    notices: list[dict] = []
    events = [
        e
        async for e in graph_runtime._salvage_final_answer(
            candidates=[llama, mistral, nemotron],
            base_url="http://x",
            api_key="k",
            temperature=0.1,
            system_prompt="s",
            user_text="q",
            findings_texts=["note"],
            on_notice=notices.append,
        )
    ]
    # Only the model whose provider still has quota is asked, with room to think,
    # and when it stays silent the used-up models are not asked again.
    assert _SilentSalvageChat.calls == [(nemotron, SALVAGE_REASONING_TOKENS)]
    assert events == [{"kind": "token", "content": SALVAGE_FALLBACK}]
    assert notices == []


def _sse_body(model: str, pieces: list[str]) -> bytes:
    def chunk(delta: dict, finish=None, usage=None) -> str:
        body = {
            "id": "x",
            "object": "chat.completion.chunk",
            "created": 1,
            "model": model,
            "choices": [] if usage else [{"index": 0, "delta": delta, "finish_reason": finish}],
        }
        if usage:
            body["usage"] = usage
        return f"data: {json.dumps(body)}\n\n"

    lines = [chunk({"role": "assistant", "content": ""})]
    lines += [chunk({"content": p}) for p in pieces]
    lines.append(chunk({}, finish="stop"))
    lines.append(chunk({}, usage={"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}))
    lines.append("data: [DONE]\n\n")
    return "".join(lines).encode()


async def test_a_sql_block_the_model_only_wrote_is_run_and_its_text_dropped(monkeypatch) -> None:
    """Data Analyst wrote "Let's run this query" plus the SQL and never called
    the tool. The runtime makes the call, tells the client to drop the streamed
    announcement, and the saved answer is the one written from the real rows."""
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "")
    monkeypatch.setattr(settings, "llm_destream_prefixes", "")
    bodies: list[dict] = []

    def _router(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        bodies.append(body)
        if any(m["role"] == "tool" for m in body["messages"]):
            pieces = ["Revenue is ", "1."]
        else:
            pieces = ["Let's run ", "this query:\n```sql\nSELECT 1 AS n\n```\n"]
        return httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            content=_sse_body(body["model"], pieces),
        )

    http_client = httpx.AsyncClient(transport=httpx.MockTransport(_router))

    async def _saver():
        return MemorySaver()

    async def _tool(name, args, user_id=None):
        return json.dumps({"columns": ["n"], "rows": [[1]], "row_count": 1, "truncated": False})

    monkeypatch.setattr(
        graph_runtime,
        "ChatOpenAI",
        lambda **kw: graph_runtime.FinalUsageChatOpenAI(http_async_client=http_client, **kw),
    )
    monkeypatch.setattr(graph_runtime, "get_checkpointer", _saver)
    monkeypatch.setattr(graph_runtime, "run_tool", _tool)
    monkeypatch.setattr(settings, "free_llm_base_url", "http://router.test/v1")
    monkeypatch.setattr(settings, "free_llm_key", "test-key-not-real")
    await engine.dispose()
    agent_id, conversation_id = await _agent_and_conversation("plain-model", ["sql_query"])
    try:
        frames = await _frames(conversation_id)
        types = [f["type"] for f in frames]
        assert types.index("reset_answer") < types.index("tool_call") < types.index("tool_result")
        assert types.count("reset_answer") == 1
        call = next(f for f in frames if f["type"] == "tool_call")
        assert call["name"] == "sql_query" and call["arguments"] == {"query": "SELECT 1 AS n"}
        result = next(f for f in frames if f["type"] == "tool_result")
        assert result["data"] == {
            "kind": "table",
            "columns": ["n"],
            "rows": [[1]],
            "row_count": 1,
            "truncated": False,
        }
        assert frames[-1]["type"] == "done" and all(f["type"] != "error" for f in frames)
        assert len(bodies) == 2, "one rescued call, then the answer"

        (row,) = await _assistant_rows(conversation_id)
        assert row.content == "Revenue is 1."
        assert row.tool_calls[0]["name"] == "sql_query"
        assert row.tool_calls[0]["data"]["rows"] == [[1]]
    finally:
        await _cleanup_agent(agent_id)
