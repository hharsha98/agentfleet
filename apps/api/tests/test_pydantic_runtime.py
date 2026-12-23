"""Hermetic tests for the Pydantic AI runtime (Phase 10 M):
services/pydantic_runtime.py and its dispatch point in routes/chat.py.

No live LLM proxy is used anywhere here — CI has none, and the happy-path
test doesn't need one: pydantic_ai ships its own offline TestModel (no
network, deterministic output), and the provider-error / dispatch tests
monkeypatch build_pydantic_agent / the runtime functions themselves, the
same monkeypatch-the-client-getter pattern test_playground.py uses.
"""

import json
import uuid

from httpx import ASGITransport, AsyncClient
from pydantic_ai import Agent as PydanticAgent
from pydantic_ai.exceptions import ModelHTTPError
from pydantic_ai.models.test import TestModel

import app.routes.chat as chat_routes
import app.services.pydantic_runtime as pydantic_runtime
from app.db import SessionLocal, engine
from app.main import app
from app.models import Agent, Conversation


def _parse_sse(text: str) -> list[dict]:
    events = []
    for block in text.strip().split("\n\n"):
        block = block.strip()
        if not block:
            continue
        assert block.startswith("data: ")
        events.append(json.loads(block[len("data: ") :]))
    return events


async def _make_agent_and_conversation(*, runtime: str) -> tuple[uuid.UUID, uuid.UUID]:
    """Insert a throwaway agent + conversation directly (bypassing the API,
    like test_playground.py's experiment fixtures) and return plain (id, id)
    values — not ORM instances — so callers don't touch an expired/closed
    session's attributes after this function returns."""
    async with SessionLocal() as session:
        agent = Agent(
            slug=f"test-pydantic-{uuid.uuid4().hex[:8]}",
            name="Test Pydantic Agent",
            description="",
            system_prompt="You are terse.",
            model="test-model",
            tools=[],
            runtime=runtime,
        )
        session.add(agent)
        await session.flush()
        conversation = Conversation(agent_id=agent.id)
        session.add(conversation)
        await session.commit()
        return agent.id, conversation.id


async def _cleanup(agent_ids: list[uuid.UUID]) -> None:
    async with SessionLocal() as session:
        for aid in agent_ids:
            row = await session.get(Agent, aid)
            if row:
                await session.delete(row)  # cascades to conversations/messages
        await session.commit()
    await engine.dispose()


async def test_pydantic_runtime_happy_path_streams_tokens_and_done(monkeypatch) -> None:
    """A turn through stream_chat_pydantic emits token events plus a final
    done event carrying the usage dict — the same SSE shape graph_runtime
    emits. build_pydantic_agent is swapped for one wired to pydantic_ai's
    offline TestModel so this never touches a network or the LLM proxy."""

    def _fake_build(agent_row, base_url, api_key, user_id=None, guard_hits=None, tool_events=None):
        return PydanticAgent(
            TestModel(custom_output_text="Paris is the capital of France."),
            system_prompt=agent_row.system_prompt,
        )

    monkeypatch.setattr(pydantic_runtime, "build_pydantic_agent", _fake_build)

    agent_id, conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    await engine.dispose()

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/conversations/{conversation_id}/messages",
                json={"content": "What is the capital of France?"},
            )
        assert res.status_code == 200, res.text
        events = _parse_sse(res.text)
        types = [e["type"] for e in events]

        assert "token" in types
        assert types[-1] == "done"
        usage = events[-1]["usage"]
        assert usage["tokens_in"] >= 0
        assert usage["tokens_out"] >= 0
        assert usage["cost_usd"] >= 0
        assert usage["latency_ms"] >= 0
    finally:
        await _cleanup([agent_id])


async def test_pydantic_runtime_provider_error_yields_error_event_not_exception(
    monkeypatch,
) -> None:
    """If the model provider fails (auth, rate-limit, malformed response —
    all surface as pydantic_ai.exceptions.AgentRunError subclasses), the
    turn must end with a sanitized `error` SSE frame, never an unhandled
    exception reaching the ASGI layer."""

    def _raise_build(agent_row, base_url, api_key, user_id=None, guard_hits=None, tool_events=None):
        raise ModelHTTPError(status_code=500, model_name=agent_row.model, body={"error": "boom"})

    monkeypatch.setattr(pydantic_runtime, "build_pydantic_agent", _raise_build)

    agent_id, conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    await engine.dispose()

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            res = await client.post(
                f"/api/v1/conversations/{conversation_id}/messages",
                json={"content": "hello"},
            )
        assert res.status_code == 200, res.text  # SSE endpoint always 200; failure is in-stream
        events = _parse_sse(res.text)
        assert events[-1]["type"] == "error"
        assert "ModelHTTPError" in events[-1]["message"]
        assert not any(e["type"] == "done" for e in events)
    finally:
        await _cleanup([agent_id])


async def test_chat_route_dispatches_by_agent_runtime(monkeypatch) -> None:
    """routes/chat.py's send_message picks stream_chat_pydantic when
    agent.runtime == "pydantic-ai" and stream_chat_graph otherwise (default
    Settings.agent_runtime == "langgraph") — the one dispatch point the
    spec calls for. Both runtimes are replaced with marker fakes so this
    test is about routing only, not either runtime's internals."""

    async def _fake_pydantic(conversation_id, user_text):
        yield 'data: {"type": "token", "content": "FROM_PYDANTIC_AI"}\n\n'
        yield (
            'data: {"type": "done", "usage": '
            '{"tokens_in": 0, "tokens_out": 0, "cost_usd": 0, "latency_ms": 0}}\n\n'
        )

    async def _fake_graph(conversation_id, user_text):
        yield 'data: {"type": "token", "content": "FROM_LANGGRAPH"}\n\n'
        yield (
            'data: {"type": "done", "usage": '
            '{"tokens_in": 0, "tokens_out": 0, "cost_usd": 0, "latency_ms": 0}}\n\n'
        )

    monkeypatch.setattr(chat_routes, "stream_chat_pydantic", _fake_pydantic)
    monkeypatch.setattr(chat_routes, "stream_chat_graph", _fake_graph)

    pai_agent_id, pai_conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    lg_agent_id, lg_conversation_id = await _make_agent_and_conversation(runtime="langgraph")
    await engine.dispose()

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            pai_res = await client.post(
                f"/api/v1/conversations/{pai_conversation_id}/messages",
                json={"content": "hi"},
            )
            lg_res = await client.post(
                f"/api/v1/conversations/{lg_conversation_id}/messages",
                json={"content": "hi"},
            )
        assert "FROM_PYDANTIC_AI" in pai_res.text
        assert "FROM_LANGGRAPH" in lg_res.text
        assert "FROM_LANGGRAPH" not in pai_res.text
        assert "FROM_PYDANTIC_AI" not in lg_res.text
    finally:
        await _cleanup([pai_agent_id, lg_agent_id])


async def test_pydantic_runtime_fails_over_across_the_chain_with_a_notice(monkeypatch) -> None:
    """With a failover chain configured, a model that answers 503 before its
    first token is skipped, a notice frame says so, and `done` names the
    model that really answered (the stored message does too)."""
    from pydantic_ai.models.function import FunctionModel

    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "model/a,model/b")
    # The helper's agent uses "test-model": treat it as the router alias.
    monkeypatch.setattr(settings, "llm_router_aliases", "test-model")
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)

    async def _busy_stream(messages, info):
        raise ModelHTTPError(status_code=503, model_name="model/a", body=None)
        yield "never"  # pragma: no cover - makes this an async generator

    def _fake_build(agent_row, base_url, api_key, user_id=None, guard_hits=None, tool_events=None):
        if agent_row.model == "model/a":
            model = FunctionModel(stream_function=_busy_stream)
        else:
            model = TestModel(custom_output_text="answer from b")
        return PydanticAgent(model, system_prompt=agent_row.system_prompt)

    monkeypatch.setattr(pydantic_runtime, "build_pydantic_agent", _fake_build)

    agent_id, conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    await engine.dispose()
    try:
        frames = [
            json.loads(f[6:])
            async for f in pydantic_runtime.stream_chat_pydantic(conversation_id, "hi")
        ]
        types = [f["type"] for f in frames]
        assert types.index("notice") < types.index("token")
        notice = frames[types.index("notice")]
        assert notice["kind"] == "model_switch"
        assert (notice["attempt"], notice["of"]) == (2, 2)
        assert "a is busy (503)" in notice["message"]
        assert frames[-1]["type"] == "done"
        assert frames[-1]["model"] == "model/b"
        assert frames[-1]["model_label"] == "b"
    finally:
        await _cleanup([agent_id])


async def test_pydantic_runtime_done_names_the_agents_own_model_without_a_chain(
    monkeypatch,
) -> None:
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "llm_model_chain", "")

    def _fake_build(agent_row, base_url, api_key, user_id=None, guard_hits=None, tool_events=None):
        return PydanticAgent(TestModel(custom_output_text="ok"), system_prompt="x")

    monkeypatch.setattr(pydantic_runtime, "build_pydantic_agent", _fake_build)
    agent_id, conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    await engine.dispose()
    try:
        frames = [
            json.loads(f[6:])
            async for f in pydantic_runtime.stream_chat_pydantic(conversation_id, "hi")
        ]
        assert frames[-1]["type"] == "done"
        assert frames[-1]["model"] == "test-model"
    finally:
        await _cleanup([agent_id])


async def test_pydantic_runtime_runs_lossy_router_models_without_streaming(monkeypatch) -> None:
    """A cloudflare-ai/ model loses number-only stream chunks, so the runtime
    makes one non-stream run: the exact text arrives as a single token event
    and usage is reported once (50 in / 20 out)."""
    from pydantic_ai.messages import ModelResponse, TextPart
    from pydantic_ai.models.function import FunctionModel
    from pydantic_ai.usage import RequestUsage

    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "cloudflare-ai/@cf/meta/llama-x")
    monkeypatch.setattr(settings, "llm_router_aliases", "test-model")
    monkeypatch.setattr(settings, "llm_destream_prefixes", "cloudflare-ai/")
    streamed = []

    async def _stream_fn(messages, info):  # must never be used
        streamed.append(1)
        yield "should not stream"

    def _answer(messages, info):
        return ModelResponse(
            parts=[TextPart("Prices rose 12 percent to 49 euros in 2026.")],
            usage=RequestUsage(input_tokens=50, output_tokens=20),
        )

    def _fake_build(agent_row, base_url, api_key, user_id=None, guard_hits=None, tool_events=None):
        assert agent_row.model == "cloudflare-ai/@cf/meta/llama-x"
        return PydanticAgent(FunctionModel(_answer, stream_function=_stream_fn), system_prompt="x")

    monkeypatch.setattr(pydantic_runtime, "build_pydantic_agent", _fake_build)
    agent_id, conversation_id = await _make_agent_and_conversation(runtime="pydantic-ai")
    await engine.dispose()
    try:
        frames = [
            json.loads(f[6:])
            async for f in pydantic_runtime.stream_chat_pydantic(conversation_id, "hi")
        ]
        tokens = [f["content"] for f in frames if f["type"] == "token"]
        assert tokens == ["Prices rose 12 percent to 49 euros in 2026."]
        assert not streamed
        assert frames[-1]["type"] == "done"
        assert frames[-1]["model"] == "cloudflare-ai/@cf/meta/llama-x"
        assert (frames[-1]["usage"]["tokens_in"], frames[-1]["usage"]["tokens_out"]) == (50, 20)
    finally:
        await _cleanup([agent_id])


async def test_pydantic_requests_never_carry_null_assistant_content() -> None:
    from pydantic_ai.messages import (
        ModelRequest,
        ModelResponse,
        ToolCallPart,
        ToolReturnPart,
        UserPromptPart,
    )
    from pydantic_ai.models import ModelRequestParameters
    from pydantic_ai.providers.openai import OpenAIProvider

    model = pydantic_runtime._LastUsageChatModel(
        "cloudflare-ai/@cf/meta/llama-x",
        provider=OpenAIProvider(base_url="http://router.test/v1", api_key="x"),
    )
    history = [
        ModelRequest(parts=[UserPromptPart(content="find videos")]),
        ModelResponse(
            parts=[ToolCallPart(tool_name="web_search", args={"query": "q"}, tool_call_id="c1")]
        ),
        ModelRequest(
            parts=[ToolReturnPart(tool_name="web_search", content="r", tool_call_id="c1")]
        ),
    ]
    mapped = await model._map_messages(history, ModelRequestParameters())
    assistant = [m for m in mapped if m["role"] == "assistant"]
    assert assistant and assistant[0].get("tool_calls")
    assert all(m.get("content") is not None for m in assistant)
