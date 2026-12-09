"""Model failover (app/llm_resilience.py) — hermetic: fake clients only, no
network, no real model.

Covers: alias replacement, which errors move on to the next model and which
do not, streaming failover (only before the first chunk), notices, the
resolved model, the reasoning-model token bump, "chain empty means old
behaviour", the playground model list and the plain-English busy message.
"""

import asyncio
from types import SimpleNamespace

import httpx
import openai
import pytest

from app.config import get_settings
from app.llm_resilience import (
    AllModelsBusyError,
    EmptyAnswerError,
    ResilientAsyncOpenAI,
    candidate_models,
    emit_notice,
    friendly_error,
    is_retryable,
    model_label,
    notice_sink,
    resolved_model,
    retry_reason,
)

LLAMA70 = "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast"
MISTRAL = "cloudflare-ai/@cf/mistralai/mistral-small-3.1-24b-instruct"
SCOUT = "cloudflare-ai/@cf/meta/llama-4-scout-17b-16e-instruct"
NEMOTRON = "openrouter/nvidia/nemotron-3.5-lightning:free"
LLAMA8 = "cloudflare-ai/@cf/meta/llama-3.1-8b-instruct-fast"
CHAIN = [LLAMA70, MISTRAL, SCOUT, NEMOTRON, LLAMA8]


@pytest.fixture
def chain(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", ",".join(CHAIN))
    monkeypatch.setattr(settings, "llm_router_aliases", "auto/best-chat")
    monkeypatch.setattr(settings, "llm_chain_max_attempts", 6)
    monkeypatch.setattr(settings, "llm_chain_backoff_seconds", 0)
    monkeypatch.setattr(settings, "llm_first_token_timeout_seconds", 0.2)
    return settings


# --- fakes -------------------------------------------------------------------


def status_error(status: int, message: str = "boom") -> openai.APIStatusError:
    request = httpx.Request("POST", "http://omniroute.test/v1/chat/completions")
    response = httpx.Response(status, request=request)
    return openai.APIStatusError(message, response=response, body={"error": {"message": message}})


def timeout_error() -> openai.APITimeoutError:
    return openai.APITimeoutError(request=httpx.Request("POST", "http://omniroute.test"))


def reply(text: str | None = "hello", tool_calls=None):
    message = SimpleNamespace(content=text, tool_calls=tool_calls)
    return SimpleNamespace(choices=[SimpleNamespace(message=message)], usage=None)


def no_choices():
    return SimpleNamespace(choices=[], usage=None)


def chunk(text: str):
    return SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=text))])


class FakeStream:
    def __init__(self, items, fail_after: Exception | None = None, delay: float = 0.0) -> None:
        self._items = list(items)
        self._fail_after = fail_after
        self._delay = delay
        self.closed = False

    def __aiter__(self):
        return self._gen()

    async def _gen(self):
        if self._delay:
            await asyncio.sleep(self._delay)
        for item in self._items:
            yield item
        if self._fail_after is not None:
            raise self._fail_after

    async def close(self):
        self.closed = True


class FakeClient:
    """script maps model id -> list of outcomes consumed one per call. An
    outcome is an Exception (raised) or a response/stream (returned)."""

    def __init__(self, script: dict) -> None:
        self.script = {k: list(v) for k, v in script.items()}
        self.calls: list[dict] = []
        self.models = SimpleNamespace(list=self._list)
        self.max_retries = 1
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    async def _list(self):
        return SimpleNamespace(data=[SimpleNamespace(id="x")])

    async def _create(self, **kwargs):
        self.calls.append(kwargs)
        outcomes = self.script.get(kwargs["model"])
        if not outcomes:
            raise AssertionError(f"unexpected call for {kwargs['model']}")
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    @property
    def called_models(self) -> list[str]:
        return [c["model"] for c in self.calls]


def collect_notices():
    notices: list[dict] = []
    return notices, notice_sink(notices.append)


# --- candidate_models ---------------------------------------------------------


def test_candidates_empty_chain_means_just_the_requested_model(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "llm_model_chain", "")
    assert candidate_models("auto/best-chat") == ["auto/best-chat"]
    assert candidate_models("some/model") == ["some/model"]


def test_candidates_alias_is_replaced_by_chain_and_never_called(chain) -> None:
    assert candidate_models("auto/best-chat") == CHAIN


def test_candidates_requested_model_first_then_chain_deduplicated(chain) -> None:
    assert candidate_models("my/own-model")[0] == "my/own-model"
    assert candidate_models(MISTRAL) == [MISTRAL, LLAMA70, SCOUT, NEMOTRON, LLAMA8]


def test_candidates_capped_by_max_attempts(chain) -> None:
    chain.llm_chain_max_attempts = 3
    assert candidate_models("auto/best-chat") == CHAIN[:3]
    assert len(candidate_models("my/own-model")) == 3


# --- what is retryable ----------------------------------------------------------


@pytest.mark.parametrize(
    "exc, expected",
    [
        (status_error(503, "Maximum combo retry limit reached"), "busy (503)"),
        (status_error(429), "rate-limited (429)"),
        (status_error(500), "having problems (500)"),
        (status_error(502), "having problems (502)"),
        (status_error(410, "model has reached its end of life"), "retired (410)"),
        (status_error(404), "not available (404)"),
        (status_error(403), "blocked by its provider (403)"),
        (
            status_error(400, "Model x is not available in the active live catalog"),
            "not available (400)",
        ),
        (status_error(400, "Unknown model: abc"), "not available (400)"),
        (status_error(400, "this model is deprecated"), "not available (400)"),
        (timeout_error(), "timed out"),
        (TimeoutError(), "timed out"),
        (EmptyAnswerError("m"), "returned an empty answer"),
    ],
)
def test_retryable_failures_have_a_human_reason(exc, expected) -> None:
    assert retry_reason(exc) == expected
    assert is_retryable(exc)


@pytest.mark.parametrize(
    "exc",
    [
        status_error(401, "bad key"),
        status_error(400, "messages must be a list"),
        status_error(422),
        ValueError("our bug"),
        AllModelsBusyError(5),
    ],
)
def test_non_retryable_failures(exc) -> None:
    assert retry_reason(exc) is None
    assert not is_retryable(exc)


def test_empty_responses_are_retryable_but_real_ones_are_not() -> None:
    assert retry_reason(no_choices()) == "returned an empty answer"
    assert retry_reason(reply("")) == "returned an empty answer"
    assert retry_reason(reply(None)) == "returned an empty answer"
    assert retry_reason(reply("hi")) is None
    # No text but a tool call is a real answer.
    assert retry_reason(reply(None, tool_calls=[{"id": "1"}])) is None


# --- non-streaming failover -----------------------------------------------------


@pytest.mark.parametrize(
    "failure",
    [
        status_error(503, "Maximum combo retry limit reached"),
        status_error(429),
        status_error(500),
        timeout_error(),
        status_error(410, "model has reached its end of life"),
        status_error(400, "not available in the active live catalog"),
        status_error(404),
        status_error(403),
        no_choices(),
        reply(""),
    ],
    ids=["503", "429", "500", "timeout", "410", "catalog-400", "404", "403", "no-choices", "empty"],
)
async def test_fails_over_to_next_model(chain, failure) -> None:
    inner = FakeClient({LLAMA70: [failure], MISTRAL: [reply("from mistral")]})
    client = ResilientAsyncOpenAI(inner)
    notices, sink = collect_notices()
    with sink:
        out = await client.chat.completions.create(model="auto/best-chat", messages=[])
        assert resolved_model() == MISTRAL
    assert out.choices[0].message.content == "from mistral"
    # The alias itself is never called.
    assert inner.called_models == [LLAMA70, MISTRAL]
    assert len(notices) == 1


@pytest.mark.parametrize(
    "failure", [status_error(401, "bad key"), status_error(400, "messages must be a list")]
)
async def test_no_failover_on_401_or_generic_400(chain, failure) -> None:
    inner = FakeClient({LLAMA70: [failure], MISTRAL: [reply()]})
    client = ResilientAsyncOpenAI(inner)
    with pytest.raises(openai.APIStatusError):
        await client.chat.completions.create(model="auto/best-chat", messages=[])
    assert inner.called_models == [LLAMA70]


async def test_notices_carry_attempt_of_and_labels(chain) -> None:
    inner = FakeClient(
        {
            LLAMA70: [status_error(503)],
            MISTRAL: [status_error(429)],
            SCOUT: [reply("third time lucky")],
        }
    )
    client = ResilientAsyncOpenAI(inner)
    notices, sink = collect_notices()
    with sink:
        await client.chat.completions.create(model="auto/best-chat", messages=[])
    assert [n["type"] for n in notices] == ["notice", "notice"]
    assert [n["kind"] for n in notices] == ["model_switch", "model_switch"]
    assert [(n["attempt"], n["of"]) for n in notices] == [(2, 5), (3, 5)]
    assert [n["model_label"] for n in notices] == ["Mistral Small 3.1", "Llama 4 Scout"]
    assert notices[0]["message"] == (
        "Llama 3.3 70B is busy (503), so I switched to Mistral Small 3.1 (try 2 of 5)."
    )
    assert "rate-limited (429)" in notices[1]["message"]


async def test_all_models_failing_raises_plain_english_busy_error(chain) -> None:
    inner = FakeClient({m: [status_error(503)] for m in CHAIN})
    client = ResilientAsyncOpenAI(inner)
    with pytest.raises(AllModelsBusyError) as info:
        await client.chat.completions.create(model="auto/best-chat", messages=[])
    assert str(info.value) == (
        "All 5 free AI models are busy or out of quota right now (rate limit). "
        "Please try again in a minute."
    )
    assert inner.called_models == CHAIN
    assert friendly_error(info.value) == str(info.value)


def test_busy_message_is_classified_as_transient_by_the_orchestrator() -> None:
    from app.services.orchestrator import classify_failure

    assert classify_failure(friendly_error(AllModelsBusyError(5))) == "transient"
    # The exact text as it reaches the orchestrator inside an error frame.
    assert (
        classify_failure(
            "All 5 free AI models are busy or out of quota right now (rate limit). "
            "Please try again in a minute."
        )
        == "transient"
    )


def test_friendly_errors_are_plain_english_with_a_class_name_for_classification() -> None:
    from app.services.orchestrator import classify_failure

    rate = friendly_error(status_error(429))
    assert "rate limited" in rate and "HTTP 429" in rate
    assert classify_failure(rate) == "transient"
    assert classify_failure(friendly_error(status_error(503))) == "transient"
    assert classify_failure(friendly_error(timeout_error())) == "transient"
    assert "rejected the request" in friendly_error(status_error(400))
    assert classify_failure(friendly_error(status_error(400))) == "approach"
    # Never a bare class name.
    assert friendly_error(ValueError("x")).startswith("The AI model run stopped unexpectedly")


async def test_resolved_model_is_the_one_that_succeeded(chain) -> None:
    inner = FakeClient({LLAMA70: [reply("direct")]})
    client = ResilientAsyncOpenAI(inner)
    with notice_sink(lambda n: None):
        assert resolved_model() is None
        await client.chat.completions.create(model="auto/best-chat", messages=[])
        assert resolved_model() == LLAMA70


async def test_nemotron_gets_at_least_400_max_tokens(chain) -> None:
    inner = FakeClient(
        {
            LLAMA70: [status_error(503)],
            MISTRAL: [status_error(503)],
            SCOUT: [status_error(503)],
            NEMOTRON: [reply("thought hard")],
        }
    )
    client = ResilientAsyncOpenAI(inner)
    await client.chat.completions.create(model="auto/best-chat", messages=[], max_tokens=50)
    by_model = {c["model"]: c for c in inner.calls}
    assert by_model[NEMOTRON]["max_tokens"] == 400
    # Other models keep what the caller asked for.
    assert by_model[LLAMA70]["max_tokens"] == 50


async def test_nemotron_keeps_a_larger_max_tokens(chain) -> None:
    inner = FakeClient({NEMOTRON: [reply("ok")]})
    client = ResilientAsyncOpenAI(inner)
    await client.chat.completions.create(model=NEMOTRON, messages=[], max_tokens=900)
    assert inner.calls[0]["max_tokens"] == 900


# --- streaming ---------------------------------------------------------------------


async def _read(stream) -> list[str]:
    return [c.choices[0].delta.content async for c in stream]


async def test_stream_fails_over_before_first_chunk(chain) -> None:
    inner = FakeClient(
        {
            LLAMA70: [status_error(503)],
            MISTRAL: [FakeStream([chunk("he"), chunk("llo")])],
        }
    )
    client = ResilientAsyncOpenAI(inner)
    notices, sink = collect_notices()
    with sink:
        stream = await client.chat.completions.create(
            model="auto/best-chat", messages=[], stream=True
        )
        assert await _read(stream) == ["he", "llo"]
        assert resolved_model() == MISTRAL
    assert inner.called_models == [LLAMA70, MISTRAL]
    assert notices and notices[0]["model_label"] == "Mistral Small 3.1"


async def test_stream_that_never_sends_a_chunk_times_out_and_fails_over(chain) -> None:
    inner = FakeClient(
        {
            LLAMA70: [FakeStream([chunk("late")], delay=5)],
            MISTRAL: [FakeStream([chunk("fast")])],
        }
    )
    client = ResilientAsyncOpenAI(inner)
    with notice_sink(lambda n: None):
        stream = await client.chat.completions.create(
            model="auto/best-chat", messages=[], stream=True
        )
        assert await _read(stream) == ["fast"]


async def test_stream_with_no_chunks_counts_as_empty_and_fails_over(chain) -> None:
    inner = FakeClient({LLAMA70: [FakeStream([])], MISTRAL: [FakeStream([chunk("x")])]})
    client = ResilientAsyncOpenAI(inner)
    with notice_sink(lambda n: None):
        stream = await client.chat.completions.create(
            model="auto/best-chat", messages=[], stream=True
        )
        assert await _read(stream) == ["x"]
    assert inner.called_models == [LLAMA70, MISTRAL]


async def test_no_failover_after_the_first_chunk(chain) -> None:
    inner = FakeClient(
        {
            LLAMA70: [FakeStream([chunk("part")], fail_after=status_error(503))],
            MISTRAL: [FakeStream([chunk("never")])],
        }
    )
    client = ResilientAsyncOpenAI(inner)
    stream = await client.chat.completions.create(model="auto/best-chat", messages=[], stream=True)
    seen = []
    with pytest.raises(openai.APIStatusError):
        async for c in stream:
            seen.append(c.choices[0].delta.content)
    assert seen == ["part"]
    assert inner.called_models == [LLAMA70]


# --- chain empty = old behaviour ---------------------------------------------------


async def test_empty_chain_is_a_pure_passthrough(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "llm_model_chain", "")
    err = status_error(503, "Maximum combo retry limit reached")
    inner = FakeClient({"auto/best-chat": [err, no_choices()]})
    client = ResilientAsyncOpenAI(inner)
    notices, sink = collect_notices()
    with sink:
        with pytest.raises(openai.APIStatusError) as info:
            await client.chat.completions.create(model="auto/best-chat", messages=[], max_tokens=5)
        assert info.value is err
        # An empty answer is handed back untouched too (no failover, no check).
        out = await client.chat.completions.create(model="auto/best-chat", messages=[])
        assert out.choices == []
    assert notices == []
    assert inner.calls[0] == {"model": "auto/best-chat", "messages": [], "max_tokens": 5}


async def test_other_attributes_pass_through() -> None:
    inner = FakeClient({})
    client = ResilientAsyncOpenAI(inner)
    assert client.max_retries == 1
    assert (await client.models.list()).data[0].id == "x"


def test_emit_notice_without_a_sink_is_a_no_op() -> None:
    emit_notice({"type": "notice"})  # must not raise


def test_model_labels() -> None:
    assert model_label(LLAMA70) == "Llama 3.3 70B"
    assert model_label(MISTRAL) == "Mistral Small 3.1"
    assert model_label(SCOUT) == "Llama 4 Scout"
    assert model_label(NEMOTRON) == "Nemotron 3.5 Lightning"
    assert model_label(LLAMA8) == "Llama 3.1 8B"
    assert model_label("auto/best-chat") == "OmniRoute auto"
    assert model_label("vendor/some-model") == "some-model"


# --- playground ----------------------------------------------------------------------


async def test_playground_models_offers_the_chain_and_never_the_alias(chain, monkeypatch) -> None:
    from app.routes import playground

    class Boom:
        async def list(self):
            raise RuntimeError("router down")

    monkeypatch.setattr(playground, "get_llm_client", lambda: SimpleNamespace(models=Boom()))
    body = await playground.list_playground_models(user=None)
    assert body == {"models": CHAIN}
    assert "auto/best-chat" not in body["models"]


async def test_playground_run_is_served_by_the_chain(chain, monkeypatch) -> None:
    from app.routes import playground
    from app.schemas import PlaygroundRunRequest

    inner = FakeClient({LLAMA70: [status_error(503)], MISTRAL: [reply("A/B answer")]})
    monkeypatch.setattr(playground, "get_llm_client", lambda: ResilientAsyncOpenAI(inner))
    payload = PlaygroundRunRequest(model="auto/best-chat", user_message="hi")
    out = await playground.run_playground(payload, user=None)
    assert out["output"] == "A/B answer"
    assert inner.called_models == [LLAMA70, MISTRAL]


async def test_playground_run_all_busy_is_a_plain_503(chain, monkeypatch) -> None:
    from fastapi import HTTPException

    from app.routes import playground
    from app.schemas import PlaygroundRunRequest

    inner = FakeClient({m: [status_error(503)] for m in CHAIN})
    monkeypatch.setattr(playground, "get_llm_client", lambda: ResilientAsyncOpenAI(inner))
    payload = PlaygroundRunRequest(model="auto/best-chat", user_message="hi")
    with pytest.raises(HTTPException) as info:
        await playground.run_playground(payload, user=None)
    assert info.value.status_code == 503
    assert "busy or out of quota" in info.value.detail


# --- default output cap (answers were cut at the router's 256-token default) ----


async def test_max_tokens_default_is_injected_when_absent(monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "llm_model_chain", "")
    monkeypatch.setattr(settings, "llm_max_output_tokens", 1500)
    inner = FakeClient({"some/model": [reply("a"), reply("b")]})
    client = ResilientAsyncOpenAI(inner)
    await client.chat.completions.create(model="some/model", messages=[])
    await client.chat.completions.create(model="some/model", messages=[], max_tokens=None)
    assert [c["max_tokens"] for c in inner.calls] == [1500, 1500]


async def test_explicit_max_tokens_is_never_overridden(monkeypatch) -> None:
    monkeypatch.setattr(get_settings(), "llm_model_chain", "")
    inner = FakeClient({"some/model": [reply("a"), reply("b")]})
    client = ResilientAsyncOpenAI(inner)
    await client.chat.completions.create(model="some/model", messages=[], max_tokens=80)
    await client.chat.completions.create(model="some/model", messages=[], max_completion_tokens=600)
    assert inner.calls[0]["max_tokens"] == 80
    assert "max_tokens" not in inner.calls[1] and inner.calls[1]["max_completion_tokens"] == 600


async def test_max_tokens_default_applies_with_the_chain_and_nemotron_bump_still_works(
    chain,
) -> None:
    chain.llm_max_output_tokens = 1500
    inner = FakeClient({LLAMA70: [status_error(503)], MISTRAL: [reply("ok")]})
    client = ResilientAsyncOpenAI(inner)
    await client.chat.completions.create(model="auto/best-chat", messages=[])
    assert [c["max_tokens"] for c in inner.calls] == [1500, 1500]
    inner2 = FakeClient({NEMOTRON: [reply("ok")]})
    await ResilientAsyncOpenAI(inner2).chat.completions.create(
        model=NEMOTRON, messages=[], max_tokens=10
    )
    assert inner2.calls[0]["max_tokens"] == 400
