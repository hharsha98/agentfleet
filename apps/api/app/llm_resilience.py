"""Model failover for free, rate-limited LLM endpoints.

Why this exists: the free router alias (`auto/best-chat`) tries dozens of
models, many retired, and answers HTTP 503 "Maximum combo retry limit
reached" after ~10 s. A handful of pinned models do work. So every LLM call
walks an ordered chain of models (Settings.llm_model_chain) and moves on to
the next one when a model is busy, retired, slow or silent — telling the UI
what it is doing through "notice" frames instead of going quiet.

With Settings.llm_model_chain empty (default) NOTHING here changes behaviour:
`ResilientAsyncOpenAI` is a pure pass-through.

Pieces:
- candidate_models / retry_reason / is_retryable: the rules.
- note_model_failure: a model that answered 429 is tried last for a while;
  a provider whose daily free allowance is used up is tried last until
  00:00 UTC (out_of_daily_quota).
- notice_sink / emit_notice: a context-local channel the chat loops read to
  yield `notice` SSE frames. resolved_model(): which model answered.
- ResilientAsyncOpenAI: wraps any AsyncOpenAI-shaped client.
- friendly_error: plain-English text for error frames.
"""

import asyncio
import contextlib
import logging
import re
import time
from collections.abc import AsyncIterator, Callable, Iterator
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import openai
from openai.types.chat import ChatCompletionChunk
from openai.types.chat.chat_completion_chunk import (
    Choice as ChunkChoice,
)
from openai.types.chat.chat_completion_chunk import (
    ChoiceDelta,
    ChoiceDeltaToolCall,
    ChoiceDeltaToolCallFunction,
)

from app.config import get_settings

logger = logging.getLogger(__name__)

# The reasoning model burns tokens "thinking" before it writes; with a small
# max_tokens it returns empty text. Give it room.
REASONING_MODEL_MARKER = "nemotron"
REASONING_MIN_TOKENS = 400

_MODEL_LABELS = {
    "cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast": "Llama 3.3 70B",
    "cloudflare-ai/@cf/mistralai/mistral-small-3.1-24b-instruct": "Mistral Small 3.1",
    "cloudflare-ai/@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout",
    "openrouter/nvidia/nemotron-3.5-lightning:free": "Nemotron 3.5 Lightning",
    "cloudflare-ai/@cf/meta/llama-3.1-8b-instruct-fast": "Llama 3.1 8B",
    "auto/best-chat": "OmniRoute auto",
}


def model_label(model_id: str | None) -> str:
    """Short human name for a model id (table in the demo contracts);
    unknown ids fall back to their last path segment."""
    if not model_id:
        return ""
    if model_id in _MODEL_LABELS:
        return _MODEL_LABELS[model_id]
    return model_id.rstrip("/").rsplit("/", 1)[-1]


# --- configuration helpers ---------------------------------------------------


def _split(value: str) -> list[str]:
    return [p.strip() for p in (value or "").split(",") if p.strip()]


def chain_models() -> list[str]:
    """The configured fallback chain (empty list = failover off)."""
    return _split(get_settings().llm_model_chain)


def router_aliases() -> set[str]:
    return set(_split(get_settings().llm_router_aliases))


def chain_enabled() -> bool:
    return bool(chain_models())


# --- rate-limit cool-down -----------------------------------------------------
# Through the router a 429 takes about 25 s to come back, and on a free plan
# it usually means "out of quota until the daily reset". So a model that
# answered 429 is tried LAST for a while: only the first call waits for the
# refusal, and the calls after it start on a model that still answers.
# When the refusal says the daily free allowance is used up (Cloudflare: "you
# have used up your daily free allocation"; OpenRouter: "free-models-per-day"),
# that allowance belongs to the account, so every model from that provider is
# out until the reset at 00:00 UTC.
RATE_LIMIT_COOLDOWN_SECONDS = 600.0
DAILY_QUOTA_MARKERS = ("daily free", "free-models-per-day")
_rate_limited_until: dict[str, float] = {}
_provider_out_until: dict[str, float] = {}


def model_provider(model: str) -> str:
    """The router prefix of a model id: "cloudflare-ai" for "cloudflare-ai/@cf/..."."""
    return model.split("/", 1)[0]


def is_daily_quota_error(exc: BaseException | None) -> bool:
    """True when an error, or one it was raised from, says the daily free
    allowance is used up."""
    for _ in range(4):
        if exc is None:
            return False
        text = str(exc).lower()
        if any(marker in text for marker in DAILY_QUOTA_MARKERS):
            return True
        exc = exc.__cause__ or exc.__context__
    return False


def seconds_until_utc_midnight(now: datetime | None = None) -> float:
    now = now or datetime.now(UTC)
    midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return max(60.0, (midnight - now).total_seconds())


def note_model_failure(model: str, reason: str | None, exc: BaseException | None = None) -> None:
    """Record a failed attempt. Only a rate limit (429) starts a cool-down; one
    that says the daily allowance is used up benches the whole provider until
    00:00 UTC."""
    if reason != "rate-limited (429)":
        return
    now = time.monotonic()
    _rate_limited_until[model] = now + RATE_LIMIT_COOLDOWN_SECONDS
    if is_daily_quota_error(exc):
        _provider_out_until[model_provider(model)] = now + seconds_until_utc_midnight()


def clear_model_cooldowns() -> None:
    """Forget every cool-down (tests start from a clean slate)."""
    _rate_limited_until.clear()
    _provider_out_until.clear()


def out_of_daily_quota(model: str) -> bool:
    """True while this model's provider has said its daily allowance is used up."""
    provider = model_provider(model)
    until = _provider_out_until.get(provider)
    if until is None:
        return False
    if until <= time.monotonic():
        del _provider_out_until[provider]
        return False
    return True


def _cooling_models(models: list[str]) -> set[str]:
    now = time.monotonic()
    for model, until in list(_rate_limited_until.items()):
        if until <= now:
            del _rate_limited_until[model]
    return {m for m in models if m in _rate_limited_until or out_of_daily_quota(m)}


def answering_first(models: list[str]) -> list[str]:
    """`models` with the rate-limited ones moved to the end, keeping their
    usual order; unchanged when every model is cooling down."""
    cooling = _cooling_models(models)
    return [m for m in models if m not in cooling] + [m for m in models if m in cooling]


def candidate_models(requested: str | None) -> list[str]:
    """Models to try, in order, for a request for `requested`.

    Chain empty -> just [requested] (today's behaviour). Otherwise the
    requested model goes first unless it is a router alias (those are served
    by the chain and never called), then the chain; duplicates dropped; capped
    at Settings.llm_chain_max_attempts.
    """
    settings = get_settings()
    chain = chain_models()
    if not chain:
        return [requested] if requested else []
    ordered: list[str] = []
    if requested and requested not in router_aliases():
        ordered.append(requested)
    ordered.extend(chain)
    seen: set[str] = set()
    unique = [m for m in ordered if not (m in seen or seen.add(m))]
    return answering_first(unique)[: max(1, settings.llm_chain_max_attempts)]


# --- what counts as "try the next model" -----------------------------------


class EmptyAnswerError(RuntimeError):
    """A model answered 200 but with no text and no tool calls."""


class AllModelsBusyError(RuntimeError):
    """Every model in the chain failed. The message is plain English and is
    worded so services/orchestrator.py::classify_failure labels it
    "transient" ("rate limit" is one of its keywords)."""

    def __init__(self, tried: int, details: list[tuple[str, str]] | None = None) -> None:
        self.tried = tried
        self.details = details or []
        noun = "model is" if tried == 1 else "models are"
        super().__init__(
            f"All {tried} free AI {noun} busy or out of quota right now (rate limit). "
            "Please try again in a minute."
        )


_CATALOG_HINTS = (
    "not available in the active live catalog",
    "unknown model",
    "model not found",
    "does not exist",
    "deprecated",
    "end of life",
    "decommissioned",
    "no longer available",
)


def _status_reason(status: int, message: str) -> str | None:
    lower = (message or "").lower()
    if status == 429:
        return "rate-limited (429)"
    if status == 503:
        return "busy (503)"
    if status == 410:
        return "retired (410)"
    if status == 404:
        return "not available (404)"
    if status == 403:
        return "blocked by its provider (403)"
    if status == 408:
        return "timed out"
    if status >= 500:
        return f"having problems ({status})"
    if status == 400 and any(h in lower for h in _CATALOG_HINTS):
        return "not available (400)"
    return None  # 401 and every other 4xx: our bug, do not fail over


def _is_empty_response(resp: Any) -> bool:
    choices = getattr(resp, "choices", None)
    if not choices:
        return True
    message = getattr(choices[0], "message", None)
    if message is None:
        return True
    if getattr(message, "tool_calls", None):
        return False
    content = getattr(message, "content", None)
    if isinstance(content, str):
        return not content.strip()
    return not content


def retry_reason(obj: Any) -> str | None:
    """Short human reason when `obj` (an exception or a completion response)
    means "try the next model"; None when it does not."""
    if isinstance(obj, BaseException):
        if isinstance(obj, EmptyAnswerError):
            return "returned an empty answer"
        if isinstance(obj, AllModelsBusyError):
            return None
        if isinstance(obj, openai.APITimeoutError | TimeoutError | httpx.TimeoutException):
            return "timed out"
        if isinstance(obj, openai.APIConnectionError | httpx.TransportError):
            return "unreachable"
        if isinstance(obj, openai.APIStatusError):
            message = getattr(obj, "message", "") or str(obj)
            return _status_reason(obj.status_code, message)
        # Other SDKs (pydantic-ai's ModelHTTPError) carry the HTTP status as
        # a plain attribute; their connection failures are ModelAPIError.
        status = getattr(obj, "status_code", None)
        if isinstance(status, int):
            return _status_reason(status, str(getattr(obj, "body", "") or obj))
        if type(obj).__name__ == "ModelAPIError":
            return "unreachable"
        if is_rate_limit_text_error(obj):
            return "rate-limited (429)"
        return None
    if _is_empty_response(obj):
        return "returned an empty answer"
    return None


# The router can report a limit inside the stream, with no HTTP status:
# "All credentials for model ... are cooling down" (seen on 9 Dec).
_RATE_LIMIT_TEXT = re.compile(r"cooling down|rate.?limit|too many requests", re.IGNORECASE)


def is_rate_limit_text_error(exc: BaseException) -> bool:
    """A plain openai.APIError (no HTTP status) whose text says rate limit."""
    return (
        isinstance(exc, openai.APIError)
        and not isinstance(exc, openai.APIStatusError)
        and bool(_RATE_LIMIT_TEXT.search(str(exc)))
    )


def is_retryable(obj: Any) -> bool:
    return retry_reason(obj) is not None


# --- notices + resolved model (context-local) -------------------------------

_notice_cb: ContextVar[Callable[[dict], None] | None] = ContextVar("llm_notice_cb", default=None)
_current_model: ContextVar[str | None] = ContextVar("llm_current_model", default=None)


@contextlib.contextmanager
def notice_sink(callback: Callable[[dict], None]) -> Iterator[None]:
    """Route emit_notice() calls made inside the block (same task/context) to
    `callback`. Also clears resolved_model() on entry."""
    token = _notice_cb.set(callback)
    _current_model.set(None)
    try:
        yield
    finally:
        try:
            _notice_cb.reset(token)
        except ValueError:
            # Async generators can be finalised from another context; fall
            # back to clearing instead of failing the request.
            _notice_cb.set(None)


def emit_notice(notice: dict) -> None:
    cb = _notice_cb.get()
    if cb is None:
        return
    try:
        cb(notice)
    except Exception:  # a broken UI callback must never break an LLM call
        logger.exception("notice callback failed")


def resolved_model() -> str | None:
    """The model that produced the last successful call in this context."""
    return _current_model.get()


def set_resolved_model(model: str | None) -> None:
    _current_model.set(model)


def switch_notice(
    failed_model: str, reason: str, next_model: str, attempt: int, total: int
) -> dict:
    verb = reason if reason in ("timed out", "returned an empty answer") else f"is {reason}"
    return {
        "type": "notice",
        "kind": "model_switch",
        "message": (
            f"{model_label(failed_model)} {verb}, so I switched to "
            f"{model_label(next_model)} (try {attempt} of {total})."
        ),
        "attempt": attempt,
        "of": total,
        "model_label": model_label(next_model),
    }


def bump_max_tokens(model: str, kwargs: dict) -> dict:
    """Reasoning models need room to think: raise a too-small max_tokens."""
    if REASONING_MODEL_MARKER not in (model or "").lower():
        return kwargs
    out = dict(kwargs)
    for key in ("max_tokens", "max_completion_tokens"):
        value = out.get(key)
        if value is not None and value < REASONING_MIN_TOKENS:
            out[key] = REASONING_MIN_TOKENS
    return out


# The final-answer step hands the model every note gathered so far; a
# reasoning model can spend a 1,500-token budget thinking about them and
# return no text at all.
SALVAGE_REASONING_TOKENS = 4000


def salvage_max_tokens(model: str) -> int:
    """max_tokens for the final-answer step: more room for a reasoning model."""
    base = get_settings().llm_max_output_tokens
    if REASONING_MODEL_MARKER in (model or "").lower():
        return max(base, SALVAGE_REASONING_TOKENS)
    return base


# NVIDIA's Nemotron models skip their thinking when the system prompt ends with
# this switch. Without it, in the final-answer step, Nemotron thought through
# its whole budget and wrote nothing (finish_reason=length, twice on 9 Dec);
# with it, it answered from the notes both times.
REASONING_OFF_SWITCH = "/no_think"


def salvage_system_text(model: str, system_text: str) -> str:
    """The final-answer step's system prompt, with thinking switched off for a
    reasoning model."""
    if REASONING_MODEL_MARKER in (model or "").lower():
        return f"{system_text}\n{REASONING_OFF_SWITCH}"
    return system_text


def destream_models_match(model: str | None) -> bool:
    """True when `model` is on a router whose real streams drop number-only
    chunks (Settings.llm_destream_prefixes)."""
    prefixes = _split(get_settings().llm_destream_prefixes)
    return bool(model) and any(model.startswith(p) for p in prefixes)


# A de-streamed call must finish the WHOLE answer, not just a first token.
DESTREAM_MIN_TIMEOUT_SECONDS = 90.0


def synthesize_stream_chunks(resp: Any, include_usage: bool) -> list[ChatCompletionChunk]:
    """Replay a full ChatCompletion as stream chunks: one chunk with the whole
    message, one with the finish_reason, and (when asked) one usage-only chunk
    with empty choices."""
    base = {
        "id": getattr(resp, "id", None) or "chatcmpl-destream",
        "created": getattr(resp, "created", None) or 0,
        "model": getattr(resp, "model", None) or "",
        "object": "chat.completion.chunk",
    }
    choice = resp.choices[0] if getattr(resp, "choices", None) else None
    message = getattr(choice, "message", None)
    content = getattr(message, "content", None)
    tool_calls = [
        ChoiceDeltaToolCall(
            index=i,
            id=tc.id,
            type="function",
            function=ChoiceDeltaToolCallFunction(
                name=tc.function.name, arguments=tc.function.arguments
            ),
        )
        for i, tc in enumerate(getattr(message, "tool_calls", None) or [])
    ]
    delta = ChoiceDelta(role="assistant", content=content or None, tool_calls=tool_calls or None)
    chunks = [
        ChatCompletionChunk(
            **base, choices=[ChunkChoice(index=0, delta=delta, finish_reason=None)]
        ),
        ChatCompletionChunk(
            **base,
            choices=[
                ChunkChoice(
                    index=0,
                    delta=ChoiceDelta(),
                    finish_reason=getattr(choice, "finish_reason", None) or "stop",
                )
            ],
        ),
    ]
    usage = getattr(resp, "usage", None)
    if include_usage and usage is not None:
        chunks.append(ChatCompletionChunk(**base, choices=[], usage=usage))
    return chunks


class _SyntheticStream:
    """Stream-shaped replay of an already complete response (same surface as
    _PrefetchedStream: async iteration, async with, close/aclose)."""

    def __init__(self, chunks: list[ChatCompletionChunk]) -> None:
        self._chunks = list(chunks)
        self._index = 0

    def __aiter__(self) -> "_SyntheticStream":
        return self

    async def __anext__(self) -> ChatCompletionChunk:
        if self._index >= len(self._chunks):
            raise StopAsyncIteration
        chunk = self._chunks[self._index]
        self._index += 1
        return chunk

    async def __aenter__(self) -> "_SyntheticStream":
        return self

    async def __aexit__(self, *exc: Any) -> None:
        await self.close()

    async def close(self) -> None:
        self._index = len(self._chunks)

    aclose = close


def fix_null_assistant_content(messages: Any) -> Any:
    """Return a copy of `messages` in which an assistant message with
    content None (a tool-call turn) carries "" instead. Cloudflare models
    behind the router answer HTTP 400 ("Type mismatch of
    '/messages/N/content', 'string' not in 'null'") to null content, and ""
    is valid OpenAI input everywhere. The caller's list/dicts are not mutated."""
    if not isinstance(messages, list):
        return messages
    fixed = []
    for m in messages:
        if isinstance(m, dict) and m.get("role") == "assistant" and m.get("content") is None:
            m = {**m, "content": ""}
        fixed.append(m)
    return fixed


# --- salvage (final answer from gathered notes) ---------------------------------

SALVAGE_RULES = (
    "Tool access for this turn is finished. Write your final answer now.\n"
    "- Answer ONLY from the research notes in the user's message.\n"
    "- If the notes contain no usable results, say so plainly and suggest a simpler search.\n"
    "- Never invent titles, links, names or numbers that are not in the notes.\n"
    "- Do not repeat these instructions or the word 'notes' headings; just answer."
)
SALVAGE_FALLBACK = (
    "I couldn't finish the research this time. Please try again or simplify the request."
)
_ECHO_MARKERS = (
    "Tool access for this turn is finished",
    "Research notes:",
    "Research notes gathered",
)


def salvage_user_message(user_text: str, notes: str) -> str:
    return f"{user_text}\n\nResearch notes:\n{notes}"


# A model that, with tools switched off, still "calls" one in plain text:
# `fetch_url {"url": "..."}`. That is not an answer.
_TOOL_CALL_TEXT = re.compile(r"^[A-Za-z_][\w.-]*\s*\{.*\}$", re.DOTALL)


def guard_salvage_answer(text: str) -> str:
    """Cut an echoed instruction block off a salvage answer; when nothing
    useful remains (or only a tool call written as text), return an honest
    short message instead."""
    cut = len(text)
    for marker in _ECHO_MARKERS:
        i = text.find(marker)
        if i != -1:
            cut = min(cut, i)
    cleaned = text[:cut].strip()
    if _TOOL_CALL_TEXT.match(cleaned):
        return SALVAGE_FALLBACK
    return cleaned or SALVAGE_FALLBACK


def with_default_max_tokens(kwargs: dict) -> dict:
    """Send an output cap on every completion: the router's own default (256
    tokens on the free models) truncates answers. An explicit max_tokens or
    max_completion_tokens from the caller is never changed."""
    if kwargs.get("max_tokens") is not None or kwargs.get("max_completion_tokens") is not None:
        return kwargs
    cap = get_settings().llm_max_output_tokens
    if cap and cap > 0:
        return {**kwargs, "max_tokens": cap}
    return kwargs


def friendly_error(exc: BaseException) -> str:
    """Plain-English error text for `error` frames. Keeps the exception class
    (and HTTP status) in brackets so classify_failure still has a keyword to
    work with, but never leaves it bare and never echoes provider bodies."""
    name = type(exc).__name__
    if isinstance(exc, AllModelsBusyError):
        return str(exc)
    if isinstance(exc, EmptyAnswerError):
        return "The AI model returned an empty answer. Please try again."
    if isinstance(exc, openai.APITimeoutError | TimeoutError | httpx.TimeoutException):
        return f"The AI model took too long to answer ({name}, timeout). Please try again."
    if isinstance(exc, openai.APIConnectionError | httpx.TransportError):
        return f"Could not reach the AI model service ({name}, connection error). Please try again."
    if isinstance(exc, openai.APIStatusError):
        status = exc.status_code
        if status == 429:
            return (
                f"The free AI model is rate limited right now ({name}, HTTP 429). "
                "Please try again in a minute."
            )
        if status >= 500:
            return (
                f"The AI model service is having problems ({name}, HTTP {status}). "
                "Please try again."
            )
        return f"The AI model rejected the request ({name}, HTTP {status}). Please try again."
    status = getattr(exc, "status_code", None)
    if isinstance(status, int):
        if status == 429:
            return (
                f"The free AI model is rate limited right now ({name}, HTTP 429). "
                "Please try again in a minute."
            )
        if status >= 500:
            return (
                f"The AI model service is having problems ({name}, HTTP {status}). "
                "Please try again."
            )
        return f"The AI model rejected the request ({name}, HTTP {status}). Please try again."
    if is_rate_limit_text_error(exc):
        return (
            f"The free AI model is rate limited right now ({name}, rate limit). "
            "Please try again in a minute."
        )
    return f"The AI model run stopped unexpectedly ({name}). Please try again."


# --- the wrapper -----------------------------------------------------------


async def _close_quietly(stream: Any) -> None:
    for attr in ("aclose", "close"):
        fn = getattr(stream, attr, None)
        if fn is None:
            continue
        try:
            result = fn()
            if asyncio.iscoroutine(result):
                await result
        except Exception:
            pass
        return


class _PrefetchedStream:
    """Async iterator that yields an already-read first chunk, then the rest."""

    def __init__(self, first: Any, iterator: AsyncIterator, raw: Any) -> None:
        self._first = first
        self._iterator = iterator
        self._raw = raw

    def __aiter__(self) -> AsyncIterator:
        return self._gen()

    async def _gen(self) -> AsyncIterator:
        yield self._first
        async for chunk in self._iterator:
            yield chunk

    async def close(self) -> None:
        await _close_quietly(self._raw)

    aclose = close

    async def __aenter__(self) -> "_PrefetchedStream":
        return self

    async def __aexit__(self, *exc: Any) -> None:
        await self.close()

    def __getattr__(self, name: str) -> Any:
        return getattr(self._raw, name)


class _ResilientCompletions:
    def __init__(self, inner: Any) -> None:
        self._inner = inner

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner.chat.completions, name)

    async def _destreamed(self, call_kwargs: dict) -> Any:
        """One normal call for a model whose streams are lossy, replayed as
        a stream. Errors surface here, before anything is returned."""
        settings = get_settings()
        include_usage = bool((call_kwargs.get("stream_options") or {}).get("include_usage"))
        plain = {k: v for k, v in call_kwargs.items() if k not in ("stream", "stream_options")}
        plain["stream"] = False
        plain["timeout"] = max(DESTREAM_MIN_TIMEOUT_SECONDS, settings.llm_read_timeout_seconds)
        resp = await self._inner.chat.completions.create(**plain)
        if _is_empty_response(resp):
            raise EmptyAnswerError(call_kwargs.get("model", ""))
        return _SyntheticStream(synthesize_stream_chunks(resp, include_usage))

    async def create(self, **kwargs: Any) -> Any:
        kwargs = with_default_max_tokens(kwargs)
        if "messages" in kwargs:
            kwargs = {**kwargs, "messages": fix_null_assistant_content(kwargs["messages"])}
        if not chain_enabled():
            if kwargs.get("stream") and destream_models_match(kwargs.get("model")):
                return await self._destreamed(kwargs)
            return await self._inner.chat.completions.create(**kwargs)

        settings = get_settings()
        candidates = candidate_models(kwargs.get("model"))
        total = len(candidates)
        failures: list[tuple[str, str]] = []
        for index, model in enumerate(candidates, start=1):
            call_kwargs = bump_max_tokens(model, {**kwargs, "model": model})
            try:
                if kwargs.get("stream") and destream_models_match(model):
                    result = await self._destreamed(call_kwargs)
                elif kwargs.get("stream"):
                    result = await self._open_stream(call_kwargs, settings)
                else:
                    result = await self._inner.chat.completions.create(**call_kwargs)
                    if _is_empty_response(result):
                        raise EmptyAnswerError(model)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                reason = retry_reason(exc)
                if reason is None:
                    raise
                failures.append((model, reason))
                note_model_failure(model, reason, exc)
                logger.warning("model %s failed (%s); trying next", model, reason)
                if index < total:
                    emit_notice(switch_notice(model, reason, candidates[index], index + 1, total))
                    if settings.llm_chain_backoff_seconds > 0:
                        await asyncio.sleep(settings.llm_chain_backoff_seconds)
                continue
            set_resolved_model(model)
            return result
        raise AllModelsBusyError(total, failures)

    async def _open_stream(self, call_kwargs: dict, settings: Any) -> Any:
        stream = await self._inner.chat.completions.create(**call_kwargs)
        iterator = stream.__aiter__()
        try:
            first = await asyncio.wait_for(
                iterator.__anext__(), timeout=settings.llm_first_token_timeout_seconds
            )
        except StopAsyncIteration:
            await _close_quietly(stream)
            raise EmptyAnswerError(call_kwargs.get("model", "")) from None
        except BaseException:
            await _close_quietly(stream)
            raise
        return _PrefetchedStream(first, iterator, stream)


class _ResilientChat:
    def __init__(self, inner: Any) -> None:
        self._inner = inner
        self.completions = _ResilientCompletions(inner)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner.chat, name)


class ResilientAsyncOpenAI:
    """Drop-in for AsyncOpenAI: `.chat.completions.create` fails over across
    the configured model chain; everything else passes through."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner
        self.chat = _ResilientChat(inner)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)
