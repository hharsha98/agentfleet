"""Pydantic AI-based agent runtime — a second SDK runtime (Phase 10 M; see
ARCHITECTURE.md ADR-001, "one roster agent may be re-implemented on a second
SDK later to show breadth"). This is that agent: any Agent row whose
`runtime` column is "pydantic-ai" runs its chat turns through this module
instead of graph_runtime.py's LangGraph StateGraph.

Reuses the same building blocks as graph_runtime.py: budget checks
(services/budget.py), the builtin tool functions (app.tools, wrapped as
Pydantic AI tools rather than rewritten), and cost metering (app.costs).
The SSE wire contract emitted is byte-for-byte identical to graph_runtime's
/ chat.py's: `data: {json}\n\n` frames of type token / tool_call /
tool_result / done / error — a client cannot tell which runtime produced
the stream.

Scope is intentionally narrow: two wrapped tools (web_search,
search_documents), no MCP dispatch, no recursion-limit salvage path. Tool
output does pass through the same injection guardrail as the other runtimes
(see _make_tool_wrapper). This runtime exists to demonstrate framework
breadth, not to reach feature parity with the LangGraph runtime.
"""

import asyncio
import json
import logging
import time
import types
import uuid
from collections.abc import AsyncGenerator

from pydantic_ai import Agent as PydanticAgent
from pydantic_ai.exceptions import AgentRunError
from pydantic_ai.messages import ModelMessage, ModelRequest, ModelResponse, TextPart, UserPromptPart
from pydantic_ai.models.openai import OpenAIChatModel
from pydantic_ai.providers.openai import OpenAIProvider
from sqlalchemy import select

from app.config import get_settings
from app.costs import cost_usd
from app.db import SessionLocal
from app.llm_resilience import (
    AllModelsBusyError,
    EmptyAnswerError,
    candidate_models,
    destream_models_match,
    fix_null_assistant_content,
    friendly_error,
    model_label,
    note_model_failure,
    retry_reason,
    switch_notice,
)
from app.models import Agent, Conversation, Message
from app.services.budget import check_budget
from app.services.chat import MAX_HISTORY_MESSAGES
from app.services.guardrails import wrap_tool_output
from app.services.prompt_context import with_today
from app.services.tool_data import structured
from app.tools import TOOLS, run_tool

logger = logging.getLogger(__name__)

# Which builtin tools this runtime knows how to wrap. A small, explicit
# subset (not all of app.tools.TOOLS) — this runtime's job is to show a
# second SDK works, not to carry every tool graph_runtime supports.
WRAPPABLE_TOOLS = ("web_search", "search_documents")


class _LastUsageChatModel(OpenAIChatModel):
    """OpenAIChatModel that takes the LAST streamed usage instead of summing.

    Some routers repeat a usage object on every chunk; pydantic-ai adds them
    up unless `openai_continuous_usage_stats` is set (then it replaces). That
    setting also asks the provider for `continuous_usage_stats`, which a
    strict router might reject, so stream_options is pinned to the plain
    `include_usage` the router is known to accept.
    """

    def _get_stream_options(self, model_settings):
        return {"include_usage": True}

    async def _map_messages(self, messages, model_request_parameters, *, model_settings=None):
        # Cloudflare models reject an assistant tool-call message whose
        # content is null (HTTP 400); send "" instead.
        mapped = await super()._map_messages(
            messages, model_request_parameters, model_settings=model_settings
        )
        return fix_null_assistant_content(list(mapped))


def _sse(data: dict) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


def _drain_guardrail_events(hits: list[dict]) -> list[str]:
    """One SSE "guardrail" event per hit the tool wrappers collected so far
    (same shape graph_runtime sends: type, tool, flags), then forgets them."""
    events = [_sse({"type": "guardrail", **hit}) for hit in hits]
    hits.clear()
    return events


def _drain_tool_events(events: list[dict], tool_log: list[dict]) -> list[str]:
    """tool_call + tool_result SSE frames for every tool run the wrappers
    collected so far (same shape graph_runtime sends, `data` included), and
    the saved `tool_calls` entry for each. Then forgets them."""
    frames: list[str] = []
    for event in events:
        name, args = event["name"], event["arguments"]
        data = {"data": event["data"]} if event.get("data") else {}
        frames.append(_sse({"type": "tool_call", "name": name, "arguments": args}))
        frames.append(
            _sse(
                {
                    "type": "tool_result",
                    "name": name,
                    "preview": event["result_preview"][:300],
                    **data,
                }
            )
        )
        tool_log.append({**event, "result_preview": event["result_preview"][:500]})
    events.clear()
    return frames


def _make_tool_wrapper(
    name: str,
    user_id: uuid.UUID | None = None,
    guard_hits: list[dict] | None = None,
    tool_events: list[dict] | None = None,
):
    """Thin async wrapper around an app.tools function: same (query,
    max_results) signature both wrappable tools share, delegating the real
    work to run_tool() so behavior (incl. its try/except-to-string
    fallback) stays exactly what graph_runtime and chat.py already use.
    `name` and `user_id` are captured by closure, not default args, so
    neither leaks into the JSON schema Pydantic AI builds from the function
    signature. `user_id` (the conversation's owner) is forwarded to every
    call regardless of tool name — run_tool itself only actually applies it
    to search_documents (see run_tool's docstring), so this stays a no-op
    for web_search.
    """

    async def _tool(query: str, max_results: int = 5) -> str:
        result = await run_tool(
            name, {"query": query, "max_results": max_results}, user_id=user_id
        )
        # Same guardrail as graph_runtime / chat.py: web content that looks
        # like instructions gets a "treat this as data" notice in front of it.
        guarded, flags = wrap_tool_output(result)
        if flags:
            logger.warning("guardrail flags on %s output: %s", name, flags)
            # Collected for the chat stream, which sends graph_runtime's same
            # "guardrail" event so the UI shows the badge on this runtime too.
            if guard_hits is not None:
                guard_hits.append({"tool": name, "flags": flags})
        if tool_events is not None:
            args = {"query": query, "max_results": max_results}
            event = {"name": name, "arguments": args, "result_preview": guarded}
            data = None if flags else structured(name, result, args)
            tool_events.append({**event, **({"data": data} if data else {})})
        return guarded

    _tool.__name__ = name
    return _tool


def build_pydantic_agent(
    agent_row: Agent,
    base_url: str,
    api_key: str,
    user_id: uuid.UUID | None = None,
    guard_hits: list[dict] | None = None,
    tool_events: list[dict] | None = None,
) -> PydanticAgent:
    """Assemble a Pydantic AI Agent configured from the DB row: same model
    and system_prompt an agent would use under graph_runtime, plus whichever
    of WRAPPABLE_TOOLS the row opted into via its `tools` column.

    `user_id` is the calling conversation's owner (see stream_chat_pydantic
    below), threaded into each wrapped tool so search_documents can apply
    its per-user ownership filter (app/tools.py) — the fix for the
    cross-tenant RAG leak. Optional/defaulted so this stays a drop-in
    signature for anything that doesn't need it.
    """
    model = _LastUsageChatModel(
        agent_row.model,
        provider=OpenAIProvider(base_url=base_url, api_key=api_key or "x"),
    )
    pai_agent = PydanticAgent(model, system_prompt=with_today(agent_row.system_prompt))
    for name in WRAPPABLE_TOOLS:
        if name in (agent_row.tools or []):
            description = TOOLS[name]["spec"]["function"]["description"]
            pai_agent.tool_plain(name=name, description=description)(
                _make_tool_wrapper(name, user_id, guard_hits, tool_events)
            )
    return pai_agent


def _history_to_pydantic(history: list[Message]) -> list[ModelMessage]:
    """Message rows -> Pydantic AI's own message history shape (ModelRequest
    / ModelResponse), the same replay-full-history approach graph_runtime
    and chat.py use, just in this SDK's native types instead of LangChain's."""
    messages: list[ModelMessage] = []
    for m in history:
        if m.role == "user" and m.content:
            messages.append(ModelRequest(parts=[UserPromptPart(content=m.content)]))
        elif m.role == "assistant" and m.content:
            messages.append(ModelResponse(parts=[TextPart(content=m.content)]))
    return messages


async def stream_chat_pydantic(
    conversation_id: uuid.UUID, user_text: str
) -> AsyncGenerator[str, None]:
    async with SessionLocal() as session:
        try:
            conversation = await session.get(Conversation, conversation_id)
            if conversation is None:
                yield _sse({"type": "error", "message": "Conversation not found"})
                return
            agent = await session.get(Agent, conversation.agent_id)

            violation = await check_budget(session, agent.id)
            if violation:
                yield _sse({"type": "error", "message": violation})
                return

            recent = (
                (
                    await session.execute(
                        select(Message)
                        .where(Message.conversation_id == conversation.id)
                        .order_by(Message.created_at.desc())
                        .limit(MAX_HISTORY_MESSAGES)
                    )
                )
                .scalars()
                .all()
            )
            message_history = _history_to_pydantic(list(reversed(recent)))

            session.add(Message(conversation_id=conversation.id, role="user", content=user_text))
            await session.commit()
        except Exception:
            logger.exception("pydantic-ai chat setup failed for conversation %s", conversation_id)
            yield _sse({"type": "error", "message": "Could not start the reply. Please try again."})
            return

        settings = get_settings()
        started = time.monotonic()
        parts: list[str] = []
        tokens_in = tokens_out = 0
        errored = False
        interrupted: BaseException | None = None

        # Failover: one attempt per candidate model (just the agent's own
        # model when no chain is configured). A model that fails or stays
        # silent BEFORE its first token is skipped; once text streams the
        # answer is committed to it.
        candidates = candidate_models(agent.model) or [agent.model]
        total = len(candidates)
        used_model = agent.model
        first_token_timeout = settings.llm_first_token_timeout_seconds
        guard_hits: list[dict] = []  # filled by the tool wrappers, sent as events
        tool_events: list[dict] = []  # tool runs, sent as tool_call/tool_result frames
        tool_log: list[dict] = []  # the same, as saved with the message
        try:
            for idx, name in enumerate(candidates):
                attempt_row = types.SimpleNamespace(
                    model=name, system_prompt=agent.system_prompt, tools=agent.tools
                )
                started_text = False
                try:
                    pai_agent = build_pydantic_agent(
                        attempt_row,
                        settings.free_llm_base_url,
                        settings.free_llm_key,
                        conversation.user_id,
                        guard_hits,
                        tool_events,
                    )
                    # Streaming path: the installed pydantic-ai-slim (2.31.1)
                    # supports run_stream + stream_text(delta=True) cleanly
                    # against our OpenAI-compatible proxy (verified live), so
                    # we stream real deltas rather than emitting one
                    # final-text token event.
                    if destream_models_match(name):
                        # Lossy router: real token streams drop number-only
                        # chunks, so run without streaming and emit the final
                        # text as one token event.
                        run = await asyncio.wait_for(
                            pai_agent.run(
                                user_text,
                                message_history=message_history,
                                model_settings={
                                    "temperature": agent.temperature,
                                    "max_tokens": settings.llm_max_output_tokens,
                                },
                            ),
                            timeout=max(90.0, settings.llm_read_timeout_seconds),
                        )
                        text = run.output if isinstance(run.output, str) else str(run.output)
                        for event in _drain_tool_events(tool_events, tool_log):
                            yield event
                        for event in _drain_guardrail_events(guard_hits):
                            yield event
                        if text:
                            started_text = True
                            parts.append(text)
                            yield _sse({"type": "token", "content": text})
                        run_usage = run.usage
                        tokens_in += run_usage.input_tokens or 0
                        tokens_out += run_usage.output_tokens or 0
                    else:
                        async with pai_agent.run_stream(
                            user_text,
                            message_history=message_history,
                            model_settings={
                                "temperature": agent.temperature,
                                "max_tokens": settings.llm_max_output_tokens,
                                "openai_continuous_usage_stats": True,
                            },
                        ) as result:
                            iterator = result.stream_text(delta=True).__aiter__()
                            while True:
                                try:
                                    chunk = await asyncio.wait_for(
                                        iterator.__anext__(),
                                        timeout=None if started_text else first_token_timeout,
                                    )
                                except StopAsyncIteration:
                                    break
                                # Tools run before the answer streams, so any
                                # guardrail hit is reported ahead of its text.
                                for event in _drain_tool_events(tool_events, tool_log):
                                    yield event
                                for event in _drain_guardrail_events(guard_hits):
                                    yield event
                                if chunk:
                                    started_text = True
                                    parts.append(chunk)
                                    yield _sse({"type": "token", "content": chunk})
                            for event in _drain_tool_events(tool_events, tool_log):
                                yield event
                            for event in _drain_guardrail_events(guard_hits):
                                yield event
                            usage = result.usage
                            tokens_in += usage.input_tokens or 0
                            tokens_out += usage.output_tokens or 0
                    if not started_text and total > 1:
                        raise EmptyAnswerError(name)
                except (asyncio.CancelledError, GeneratorExit):
                    raise
                except Exception as exc:
                    reason = retry_reason(exc)
                    note_model_failure(name, reason, exc)
                    if started_text or reason is None or total == 1:
                        raise
                    logger.warning("pydantic-ai model %s failed (%s); trying next", name, reason)
                    if idx + 1 >= total:
                        raise AllModelsBusyError(total) from exc
                    yield _sse(switch_notice(name, reason, candidates[idx + 1], idx + 2, total))
                    await asyncio.sleep(settings.llm_chain_backoff_seconds)
                    continue
                used_model = name
                break
        except AgentRunError as exc:
            # Base class for every Pydantic AI run-time failure (auth, rate
            # limit, malformed response, timeout, ...) — plain-English message
            # with the class name in brackets, never a provider body.
            errored = True
            logger.warning(
                "pydantic-ai provider error for conversation %s", conversation_id, exc_info=True
            )
            yield _sse({"type": "error", "message": friendly_error(exc)})
        except (asyncio.CancelledError, GeneratorExit) as exc:
            # Client disconnected mid-stream — persist the partial turn
            # below, then re-raise so the ASGI layer sees the cancellation.
            interrupted = exc
        except Exception as exc:
            errored = True
            logger.exception("pydantic-ai run failed for conversation %s", conversation_id)
            yield _sse({"type": "error", "message": friendly_error(exc)})

        full_text = "".join(parts)
        latency_ms = int((time.monotonic() - started) * 1000)
        if tokens_out == 0 and full_text:
            # Same rough estimate (~4 chars/token) graph_runtime and chat.py
            # fall back to when the provider reports no usage.
            tokens_out = max(1, len(full_text) // 4)
            tokens_in = max(1, (len(agent.system_prompt) + len(user_text)) // 4)

        if full_text or tokens_out:
            try:
                session.add(
                    Message(
                        conversation_id=conversation.id,
                        role="assistant",
                        content=full_text,
                        tool_calls=tool_log or None,
                        model=used_model,
                        tokens_in=tokens_in,
                        tokens_out=tokens_out,
                        cost_usd=cost_usd(used_model, tokens_in, tokens_out),
                        latency_ms=latency_ms,
                    )
                )
                await session.commit()
            except Exception:
                logger.exception(
                    "failed to persist assistant turn (pydantic-ai runtime) for %s", conversation_id
                )

        if interrupted is not None:
            raise interrupted

        if not errored:
            yield _sse(
                {
                    "type": "done",
                    "model": used_model,
                    "model_label": model_label(used_model),
                    "usage": {
                        "tokens_in": tokens_in,
                        "tokens_out": tokens_out,
                        "cost_usd": cost_usd(used_model, tokens_in, tokens_out),
                        "latency_ms": latency_ms,
                    },
                }
            )
