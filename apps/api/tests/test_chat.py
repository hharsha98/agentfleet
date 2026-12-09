"""Tests for stream_chat's `model_override` parameter (services/chat.py) —
Layer 2 of the self-healing feature: an escalation attempt must run on a
DIFFERENT (stronger) model than the one that just failed, and that model
must also be what gets metered, or the cost dashboard would silently
misattribute the spend to the agent's default model.

Hermetic: `get_llm_client` is monkeypatched to a fake OpenAI-shaped async
client returning canned streaming chunks — no network, no real model, same
promise as test_orchestrator_self_heal.py.
"""

import json
import uuid
from types import SimpleNamespace

from sqlalchemy import select

from app.db import SessionLocal, engine
from app.models import Agent, Conversation, Message
from app.services import chat as chat_module
from app.services.chat import stream_chat


def _chunk(content: str | None = None, usage: object | None = None):
    """Mimic one OpenAI streaming chunk: a content delta, OR (on the final
    chunk) empty choices carrying usage — same shape services/chat.py
    already handles for the real provider."""
    delta = SimpleNamespace(content=content, tool_calls=None)
    choices = [SimpleNamespace(delta=delta)] if content is not None else []
    return SimpleNamespace(choices=choices, usage=usage)


class _FakeCompletions:
    def __init__(self, chunks: list, captured_kwargs: list[dict]) -> None:
        self._chunks = chunks
        self._captured = captured_kwargs

    async def create(self, **kwargs):
        # Record exactly what stream_chat asked the provider for, so tests
        # can assert which model the CALL used (not just what got stored).
        self._captured.append(kwargs)

        async def _gen():
            for c in self._chunks:
                yield c

        return _gen()


class _FakeClient:
    def __init__(self, chunks: list, captured_kwargs: list[dict]) -> None:
        self.chat = SimpleNamespace(completions=_FakeCompletions(chunks, captured_kwargs))


async def _make_agent(slug: str, model: str) -> uuid.UUID:
    async with SessionLocal() as session:
        agent = Agent(
            slug=slug,
            name="Chat Override Test Agent",
            description="Created by test_chat.py",
            system_prompt="You are a test agent.",
            model=model,
        )
        session.add(agent)
        await session.commit()
        await session.refresh(agent)
        return agent.id


async def _make_conversation(agent_id: uuid.UUID) -> uuid.UUID:
    async with SessionLocal() as session:
        conversation = Conversation(agent_id=agent_id, title="test conversation")
        session.add(conversation)
        await session.commit()
        await session.refresh(conversation)
        return conversation.id


async def _cleanup(agent_id: uuid.UUID) -> None:
    async with SessionLocal() as session:
        agent = await session.get(Agent, agent_id)
        if agent:
            await session.delete(agent)  # cascades to Conversations/Messages
        await session.commit()
    await engine.dispose()


async def _last_assistant_message(conversation_id: uuid.UUID) -> Message:
    async with SessionLocal() as session:
        return (
            await session.execute(
                select(Message)
                .where(Message.conversation_id == conversation_id, Message.role == "assistant")
                .order_by(Message.created_at.desc())
                .limit(1)
            )
        ).scalar_one()


# --- no override: today's behaviour is untouched ----------------------------


async def test_stream_chat_no_override_uses_agent_model(monkeypatch) -> None:
    await engine.dispose()
    agent_id = await _make_agent(f"chat-default-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)

        captured: list[dict] = []
        chunks = [
            _chunk("hello"),
            _chunk(usage=SimpleNamespace(prompt_tokens=3, completion_tokens=2)),
        ]
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: _FakeClient(chunks, captured))

        frames = [f async for f in stream_chat(conversation_id, "hi")]

        # The provider call used the agent's OWN model — no override passed.
        assert captured[0]["model"] == "test-model"
        message = await _last_assistant_message(conversation_id)
        assert message.model == "test-model"
        assert any('"type": "done"' in f for f in frames)
    finally:
        await _cleanup(agent_id)


# --- override: used for the call AND for metering ---------------------------


async def test_stream_chat_override_used_for_call_and_metering(monkeypatch) -> None:
    await engine.dispose()
    agent_id = await _make_agent(f"chat-override-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)

        captured: list[dict] = []
        # Big round-number token counts make the cost assertion below
        # unambiguous regardless of PRICES' exact per-token rate.
        chunks = [
            _chunk("hello"),
            _chunk(usage=SimpleNamespace(prompt_tokens=1_000_000, completion_tokens=1_000_000)),
        ]
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: _FakeClient(chunks, captured))

        frames = [
            f async for f in stream_chat(conversation_id, "hi", model_override="claude-sonnet-test")
        ]

        # The provider call used the OVERRIDE, not the agent's own model.
        assert captured[0]["model"] == "claude-sonnet-test"

        message = await _last_assistant_message(conversation_id)
        # Metering (the Message row) recorded the OVERRIDE too.
        assert message.model == "claude-sonnet-test"
        # cost_usd() prices by a "claude-sonnet" prefix match -> non-zero;
        # the agent's own "test-model" matches no PRICES prefix and would
        # have cost $0. A non-zero cost here proves metering followed the
        # override, not agent.model.
        assert float(message.cost_usd) > 0

        done_frames = [f for f in frames if '"type": "done"' in f]
        assert done_frames, "expected a done frame"
        assert '"cost_usd"' in done_frames[0]
    finally:
        await _cleanup(agent_id)


# --- model failover: notices, resolved model, plain-English errors -----------


class _ChainInner:
    """Inner client for ResilientAsyncOpenAI: `script` maps model id -> an
    Exception to raise, or a list of chunks to stream."""

    def __init__(self, script: dict) -> None:
        self.script = script
        self.calls: list[str] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    async def _create(self, **kwargs):
        self.calls.append(kwargs["model"])
        outcome = self.script[kwargs["model"]]
        if isinstance(outcome, Exception):
            raise outcome

        async def _gen():
            for c in outcome:
                yield c

        return _gen()


def _http_error(status: int):
    import httpx
    import openai

    response = httpx.Response(status, request=httpx.Request("POST", "http://router.test"))
    return openai.APIStatusError("busy", response=response, body=None)


def _use_chain(monkeypatch, models: list[str]) -> None:
    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", ",".join(models))
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)


async def test_stream_chat_emits_notice_and_reports_the_model_that_answered(monkeypatch) -> None:
    from app.llm_resilience import ResilientAsyncOpenAI

    first, second = "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast", "other/model-b"
    _use_chain(monkeypatch, [first, second])
    await engine.dispose()
    agent_id = await _make_agent(f"chat-chain-{uuid.uuid4().hex[:8]}", "auto/best-chat")
    try:
        conversation_id = await _make_conversation(agent_id)
        inner = _ChainInner(
            {
                first: _http_error(503),
                second: [
                    _chunk("hi there"),
                    _chunk(usage=SimpleNamespace(prompt_tokens=3, completion_tokens=2)),
                ],
            }
        )
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: ResilientAsyncOpenAI(inner))

        frames = [json.loads(f[6:]) for f in [x async for x in stream_chat(conversation_id, "hi")]]

        types = [f["type"] for f in frames]
        # The notice arrives before the first token and says what happened.
        assert types.index("notice") < types.index("token")
        notice = frames[types.index("notice")]
        assert notice["kind"] == "model_switch"
        assert (notice["attempt"], notice["of"]) == (2, 2)
        assert notice["model_label"] == "model-b"
        assert "Llama 3.3 70B is busy (503)" in notice["message"]
        done = frames[-1]
        assert done["type"] == "done"
        assert done["model"] == second
        assert done["model_label"] == "model-b"
        assert (await _last_assistant_message(conversation_id)).model == second
    finally:
        await _cleanup(agent_id)


async def test_stream_chat_all_models_busy_gives_a_plain_english_transient_error(
    monkeypatch,
) -> None:
    from app.llm_resilience import ResilientAsyncOpenAI
    from app.services.orchestrator import classify_failure

    models = ["model/a", "model/b"]
    _use_chain(monkeypatch, models)
    await engine.dispose()
    agent_id = await _make_agent(f"chat-busy-{uuid.uuid4().hex[:8]}", "auto/best-chat")
    try:
        conversation_id = await _make_conversation(agent_id)
        inner = _ChainInner({m: _http_error(503) for m in models})
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: ResilientAsyncOpenAI(inner))

        frames = [json.loads(f[6:]) for f in [x async for x in stream_chat(conversation_id, "hi")]]

        assert frames[-1]["type"] == "error"
        message = frames[-1]["message"]
        assert message.startswith("All 2 free AI models are busy or out of quota")
        assert classify_failure(message) == "transient"
        assert not any(f["type"] == "done" for f in frames)
    finally:
        await _cleanup(agent_id)


async def test_stream_chat_other_errors_are_not_a_bare_class_name(monkeypatch) -> None:
    class _Boom:
        chat = SimpleNamespace(completions=SimpleNamespace(create=None))

    async def _create(**kwargs):
        raise _http_error(429)

    boom = _Boom()
    boom.chat.completions.create = _create
    await engine.dispose()
    agent_id = await _make_agent(f"chat-429-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: boom)
        frames = [json.loads(f[6:]) for f in [x async for x in stream_chat(conversation_id, "hi")]]
        message = frames[-1]["message"]
        assert frames[-1]["type"] == "error"
        assert "rate limited" in message and "HTTP 429" in message
    finally:
        await _cleanup(agent_id)


# --- streamed usage must be counted once per call, not summed per chunk ------------


def _usage(p: int, c: int):
    return SimpleNamespace(prompt_tokens=p, completion_tokens=c)


def _repeated_usage_call(text: str, final: tuple[int, int], tool_call: bool) -> list:
    """Chunks like OmniRoute's: a usage object on EVERY chunk (41/0, 95/1,
    95/3, 95/3, 95/2, 95/0) and the true total on the final empty-choices one."""
    chunks = []
    for index, (p, c) in enumerate([(41, 0), (95, 1), (95, 3), (95, 3), (95, 2), (95, 0)]):
        tool_calls = None
        content = text if index == 1 else ""
        if tool_call and index == 1:
            content = None
            tool_calls = [
                SimpleNamespace(
                    index=0,
                    id="call_1",
                    function=SimpleNamespace(name="web_search", arguments='{"query": "x"}'),
                )
            ]
        delta = SimpleNamespace(content=content, tool_calls=tool_calls)
        chunks.append(SimpleNamespace(choices=[SimpleNamespace(delta=delta)], usage=_usage(p, c)))
    chunks.append(SimpleNamespace(choices=[], usage=_usage(*final)))
    return chunks


async def test_streamed_usage_is_the_final_chunk_per_call_summed_across_calls(monkeypatch) -> None:
    await engine.dispose()
    agent_id = await _make_agent(f"chat-usage-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)
        calls = [
            _repeated_usage_call("", (41, 9), tool_call=True),
            _repeated_usage_call("Final answer.", (60, 20), tool_call=False),
        ]

        class _Seq:
            def __init__(self) -> None:
                self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

            async def create(self, **kwargs):
                chunks = calls.pop(0)

                async def _gen():
                    for c in chunks:
                        yield c

                return _gen()

        async def _fake_tool(name, args, user_id=None):
            return "result"

        monkeypatch.setattr(chat_module, "get_llm_client", lambda: _Seq())
        monkeypatch.setattr(chat_module, "run_tool", _fake_tool)

        frames = [json.loads(f[6:]) for f in [x async for x in stream_chat(conversation_id, "hi")]]
        done = frames[-1]
        assert done["type"] == "done"
        # Call A final (41 in / 9 out) + call B final (60 in / 20 out).
        assert done["usage"]["tokens_in"] == 41 + 60
        assert done["usage"]["tokens_out"] == 9 + 20
        message = await _last_assistant_message(conversation_id)
        assert (message.tokens_in, message.tokens_out) == (101, 29)
    finally:
        await _cleanup(agent_id)


# --- native loop: null assistant content and the hardened forced answer --------------


async def test_native_loop_sends_empty_string_content_after_a_tool_call(monkeypatch) -> None:
    from app.config import get_settings
    from app.llm_resilience import ResilientAsyncOpenAI

    monkeypatch.setattr(get_settings(), "llm_model_chain", "")
    await engine.dispose()
    agent_id = await _make_agent(f"chat-null-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)
        tool_chunk = SimpleNamespace(
            choices=[
                SimpleNamespace(
                    delta=SimpleNamespace(
                        content=None,
                        tool_calls=[
                            SimpleNamespace(
                                index=0,
                                id="c1",
                                function=SimpleNamespace(name="web_search", arguments="{}"),
                            )
                        ],
                    )
                )
            ],
            usage=None,
        )
        outcomes = [[tool_chunk], [_chunk("Done.")]]
        sent: list[list] = []

        class _Inner:
            def __init__(self) -> None:
                self.chat = SimpleNamespace(completions=SimpleNamespace(create=self.create))

            async def create(self, **kwargs):
                sent.append(kwargs["messages"])
                chunks = outcomes.pop(0)

                async def _gen():
                    for c in chunks:
                        yield c

                return _gen()

        async def _fake_tool(name, args, user_id=None):
            return "result"

        monkeypatch.setattr(chat_module, "get_llm_client", lambda: ResilientAsyncOpenAI(_Inner()))
        monkeypatch.setattr(chat_module, "run_tool", _fake_tool)
        [x async for x in stream_chat(conversation_id, "hi")]
        second = sent[1]
        assistant = [m for m in second if m["role"] == "assistant"]
        assert assistant[0]["tool_calls"] and assistant[0]["content"] == ""
    finally:
        await _cleanup(agent_id)


async def test_native_forced_answer_has_no_trailing_system_message_and_trims_echo(
    monkeypatch,
) -> None:
    await engine.dispose()
    agent_id = await _make_agent(f"chat-force-{uuid.uuid4().hex[:8]}", "test-model")
    try:
        conversation_id = await _make_conversation(agent_id)
        monkeypatch.setattr(chat_module, "MAX_TOOL_ROUNDS", 0)  # round 0 is the forced answer
        captured: list[dict] = []
        echoed = [
            _chunk("Short answer. "),
            _chunk("Tool access for this turn is finished. Using ONLY"),
        ]
        monkeypatch.setattr(chat_module, "get_llm_client", lambda: _FakeClient(echoed, captured))
        frames = [json.loads(f[6:]) for f in [x async for x in stream_chat(conversation_id, "hi")]]
        messages = captured[0]["messages"]
        assert messages[-1]["role"] == "user"
        assert "Research notes:" in messages[-1]["content"]
        assert [m["role"] for m in messages].count("system") == 1
        assert "never invent" in messages[0]["content"].lower()
        tokens = [f["content"] for f in frames if f["type"] == "token"]
        assert tokens == ["Short answer."]
    finally:
        await _cleanup(agent_id)
