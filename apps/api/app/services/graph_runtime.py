"""LangGraph-based agent runtime — the default agent runtime (see
ARCHITECTURE.md ADR-001; toggle via Settings.agent_runtime / AGENT_RUNTIME).

Reuses every proven building block from services/chat.py (the hand-built
loop, kept as the env-switchable fallback): budget checks, the builtin tool
registry (app.tools), MCP dispatch (McpToolbox), guardrails
(wrap_tool_output), and cost metering (app.costs). What changes is *how* the
model<->tools loop runs: instead of chat.py's manual while-loop, this module
compiles a LangGraph StateGraph (model node <-> tools node, conditional
edges, durable Postgres checkpointing per turn via services/checkpointer.py
— see the THREAD-ID TRAP comment below for why "per turn" and not "per
conversation") and streams it.

The SSE wire contract emitted to the client is byte-for-byte identical to
chat.py's: `data: {json}\n\n` frames of type token / tool_call / tool_result
/ guardrail / error / done. A client (or the frontend) cannot tell which
runtime produced the stream.

The small per-turn setup/persistence steps (budget check, history load,
user-message persistence, assistant-message persistence) are intentionally
DUPLICATED from chat.py rather than extracted into a shared module —
chat.py is the battle-tested fallback and must not be edited or risk
behavior drift. The two *constants* that must stay numerically identical
across both runtimes (history window, tool-round cap) are imported from
chat.py directly so there is exactly one source of truth for them.

Robustness parity with chat.py's salvage path: some providers (e.g. Groq)
raise openai.APIError mid-stream when the model emits a malformed tool
call, and a model that keeps calling tools can also blow through
LangGraph's recursion_limit (GraphRecursionError). Either way the turn
would otherwise end with zero tokens and an "error" SSE event even though
useful tool results were already gathered. `_salvage_final_answer` mirrors
chat.py's force_answer step: flatten the tool results gathered so far into
plain-text research notes and make one final, tool-free streamed
completion asking the model to answer from those notes only.
"""

import asyncio
import json
import logging
import time
import uuid
from collections.abc import AsyncGenerator, Callable
from typing import Any

import openai
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_openai import ChatOpenAI as _BaseChatOpenAI
from langgraph.config import get_stream_writer
from langgraph.errors import GraphRecursionError
from langgraph.graph import END, MessagesState, StateGraph
from sqlalchemy import select

from app.config import get_settings
from app.costs import cost_usd
from app.db import SessionLocal
from app.llm_resilience import (
    AllModelsBusyError,
    EmptyAnswerError,
    candidate_models,
    destream_models_match,
    SALVAGE_FALLBACK,
    SALVAGE_RULES,
    fix_null_assistant_content,
    friendly_error,
    guard_salvage_answer,
    answering_first,
    model_label,
    note_model_failure,
    out_of_daily_quota,
    retry_reason,
    salvage_max_tokens,
    salvage_system_text,
    salvage_user_message,
    switch_notice,
)
from app.models import Agent, Conversation, Message
from app.services.budget import check_budget
from app.services.chat import MAX_HISTORY_MESSAGES, MAX_TOOL_ROUNDS
from app.services.checkpointer import get_checkpointer
from app.services.guardrails import wrap_tool_output
from app.services.mcp_client import McpToolbox
from app.services.prompt_context import with_today
from app.services.skipped_tool import recover_tool_call
from app.services.tool_data import structured
from app.tools import run_tool, specs_for

logger = logging.getLogger(__name__)


class FinalUsageChatOpenAI(_BaseChatOpenAI):
    """ChatOpenAI that counts streamed usage once per call.

    Some routers (OmniRoute in front of Cloudflare models) put a `usage`
    object on EVERY streamed chunk, not just the final empty-choices one.
    langchain-openai turns each into usage_metadata and adding the chunks
    sums them (~100x inflation, which also drains the daily token budget).
    Dropping `usage` from chunks that still carry choices leaves only the
    final usage chunk, which is the true total for the call.
    """

    def _get_request_payload(self, input_, *, stop=None, **kwargs):
        # langchain turns "" into null for assistant tool-call messages;
        # Cloudflare models behind the router answer 400 to null content.
        payload = super()._get_request_payload(input_, stop=stop, **kwargs)
        if "messages" in payload:
            payload["messages"] = fix_null_assistant_content(payload["messages"])
        return payload

    def _convert_chunk_to_generation_chunk(self, chunk, default_chunk_class, base_generation_info):
        if isinstance(chunk, dict) and chunk.get("usage") and chunk.get("choices"):
            chunk = {k: v for k, v in chunk.items() if k != "usage"}
        return super()._convert_chunk_to_generation_chunk(
            chunk, default_chunk_class, base_generation_info
        )


# Module-level name stays `ChatOpenAI` so tests can swap in a fake.
ChatOpenAI = FinalUsageChatOpenAI

# A tool round is (model call -> tools call); cap total graph steps so a
# model that keeps calling tools cannot loop forever. Mirrors chat.py's
# MAX_TOOL_ROUNDS while giving LangGraph's own step counter one extra slot
# for the final answer-only model call.
RECURSION_LIMIT = 2 * MAX_TOOL_ROUNDS + 1


def _sse(data: dict) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


def route_after_model(state: MessagesState) -> str:
    """Conditional edge out of the model node.

    Pure and state-only on purpose (no closures) so it's unit-testable
    without spinning up a model, tools, or a DB session: given a state
    whose last message carries tool_calls, route to "tools"; otherwise the
    model gave its final answer, so route to END.
    """
    last = state["messages"][-1]
    if getattr(last, "tool_calls", None):
        return "tools"
    return END


def tool_specs_for_agent(agent_tools: list, mcp_specs: list[dict]) -> list[dict]:
    """Assemble the OpenAI-format tool specs the model is bound to: the
    agent's opted-in builtin tools (app.tools.specs_for) plus every tool
    exposed by its connected MCP servers (McpToolbox.specs)."""
    return specs_for(agent_tools or []) + list(mcp_specs)


def build_candidate_models(
    requested: str, settings, temperature: float, tool_specs: list[dict]
) -> list[tuple[str, Any]]:
    """One ChatOpenAI per failover candidate (see app/llm_resilience.py), each
    with the same temperature/streaming settings and the agent's tools bound.
    With no chain configured this is exactly one model — today's behaviour."""
    built: list[tuple[str, Any]] = []
    for name in candidate_models(requested) or [requested]:
        chat_model = ChatOpenAI(
            model=name,
            base_url=settings.free_llm_base_url,
            api_key=settings.free_llm_key,
            temperature=temperature,
            # Lossy routers drop number-only stream chunks: those models are
            # called without streaming (the whole answer arrives at once).
            streaming=not destream_models_match(name),
            stream_usage=True,
            # Without a cap the router cuts answers at 256 tokens.
            max_tokens=settings.llm_max_output_tokens,
            timeout=settings.llm_read_timeout_seconds,
            max_retries=settings.llm_max_retries,
            # No chunk for this long = the model stalled; fail over.
            stream_chunk_timeout=settings.llm_first_token_timeout_seconds,
        )
        if tool_specs:
            chat_model = chat_model.bind_tools(tool_specs)
        built.append((name, chat_model))
    return built


async def _persist_assistant_turn(
    session,
    conversation_id: uuid.UUID,
    *,
    content: str,
    tool_log: list[dict],
    model: str,
    tokens_in: int,
    tokens_out: int,
    latency_ms: int,
) -> bool:
    """Save the assistant message. Runs on EVERY exit path (normal finish,
    salvage after the recursion limit, error after partial output) — a turn
    the user saw must also be in the history. If the request's session cannot
    commit (it may be in a failed state after an aborted stream) the write is
    retried once on a fresh session. tool_log is JSON-round-tripped first so
    an odd value in a tool's arguments, or a NUL character in scraped text,
    can never block the save."""
    # Postgres TEXT/JSONB reject the NUL character, and scraped pages (e.g.
    # YouTube/web results) can contain it — one such byte would make the
    # whole commit fail and silently drop the answer.
    safe_log = (
        json.loads(json.dumps(tool_log, default=str).replace("\\u0000", "")) if tool_log else None
    )
    content = content.replace("\x00", "")

    def _row() -> Message:
        return Message(
            conversation_id=conversation_id,
            role="assistant",
            content=content,
            tool_calls=safe_log,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            cost_usd=cost_usd(model, tokens_in, tokens_out),
            latency_ms=latency_ms,
        )

    try:
        session.add(_row())
        await session.commit()
        return True
    except Exception:
        logger.exception(
            "failed to persist assistant turn (graph runtime) for %s; retrying", conversation_id
        )
        try:
            await session.rollback()
        except Exception:
            pass
    try:
        async with SessionLocal() as fresh:
            fresh.add(_row())
            await fresh.commit()
        return True
    except Exception:
        logger.exception("failed to persist assistant turn (graph runtime) for %s", conversation_id)
        return False


def _build_graph(
    models: list[tuple[str, Any]],
    mcp_toolbox: McpToolbox,
    tool_log: list[dict],
    findings_texts: list[str],
    checkpointer,
    user_id: uuid.UUID | None = None,
    run_state: dict | None = None,
    tool_specs: list[dict] | None = None,
):
    """Compile a fresh StateGraph for one chat turn. The model and
    mcp_toolbox are per-request (bound to this agent's config and this
    turn's live MCP connections), so the graph is built per call rather
    than cached — compilation is cheap relative to a model round-trip.

    checkpointer is the process-wide singleton from services/checkpointer.py
    (obtained via `await get_checkpointer()` in the async request path, not
    at import time) — durable Postgres by default, or a MemorySaver
    fallback. It is NOT created here: a fresh pool per chat turn would
    exhaust Postgres connections and defeat the point of a shared saver.

    findings_texts accumulates the same (name, args, output) research notes
    chat.py's findings_texts does, so that if the run aborts mid-loop
    (openai.APIError / GraphRecursionError) the caller can flatten whatever
    was gathered so far into the salvage completion's research notes.
    """

    run_state = run_state if run_state is not None else {}
    total = len(models)
    tool_names = {s["function"]["name"] for s in tool_specs or []}

    def rescue_skipped_call(response):
        """A reply that only WROTE a tool call (SQL in a code block, a call as
        JSON text) becomes the real call, once per turn. The text that announced
        it is not part of the answer: the stream is told to drop it."""
        text = response.content
        if getattr(response, "tool_calls", None) or run_state.get("rescued") or not tool_names:
            return response
        rescue = recover_tool_call(
            text if isinstance(text, str) else "",
            tool_names,
            {e["name"] for e in tool_log},
        )
        if rescue is None:
            return response
        run_state["rescued"] = True
        get_stream_writer()({"sse_type": "reset_answer"})
        call = {
            "name": rescue["name"],
            "args": rescue["arguments"],
            "id": f"rescued-{uuid.uuid4().hex[:12]}",
            "type": "tool_call",
        }
        return AIMessage(content="", tool_calls=[call])

    async def call_model(state: MessagesState) -> dict:
        if total == 1:
            # No failover chain: exactly the pre-chain behaviour.
            name, model = models[0]
            response = await model.ainvoke(state["messages"])
            run_state["model"] = name
            return {"messages": [rescue_skipped_call(response)]}

        # Start from the model that answered last (sticky), then try the
        # others in order, wrapping around.
        start = run_state.get("index", 0)
        order = [(i, *models[i]) for i in list(range(start, total)) + list(range(0, start))]
        for pos, (idx, name, model) in enumerate(order):
            try:
                response = await model.ainvoke(state["messages"])
                if not (response.content or getattr(response, "tool_calls", None)):
                    raise EmptyAnswerError(name)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                reason = retry_reason(exc)
                if reason is None:
                    raise
                note_model_failure(name, reason, exc)
                logger.warning("graph model %s failed (%s); trying next", name, reason)
                if pos + 1 < total:
                    notice = switch_notice(name, reason, order[pos + 1][1], pos + 2, total)
                    get_stream_writer()({"sse_type": "notice", **notice})
                    await asyncio.sleep(get_settings().llm_chain_backoff_seconds)
                continue
            run_state["model"] = name
            run_state["index"] = idx
            return {"messages": [rescue_skipped_call(response)]}
        raise AllModelsBusyError(total)

    async def call_tools(state: MessagesState) -> dict:
        # Custom node (not prebuilt ToolNode) so every result passes through
        # our guardrails and MCP dispatch, exactly like chat.py's loop.
        last = state["messages"][-1]
        tool_calls = getattr(last, "tool_calls", None) or []
        writer = get_stream_writer()
        tool_messages: list[ToolMessage] = []
        for tc in tool_calls:
            name = tc.get("name", "")
            args = tc.get("args") or {}
            call_id = tc.get("id", "")
            writer({"sse_type": "tool_call", "name": name, "arguments": args})
            if name.startswith("mcp_"):
                result = await mcp_toolbox.call(name, args)
            else:
                result = await run_tool(name, args, user_id=user_id)
            guarded, flags = wrap_tool_output(result)
            if flags:
                writer({"sse_type": "guardrail", "tool": name, "flags": flags})
            # Complete data only for output the injection check passed.
            data = None if flags else structured(name, result, args)
            extra = {"data": data} if data else {}
            tool_log.append(
                {"name": name, "arguments": args, "result_preview": guarded[:500], **extra}
            )
            findings_texts.append(
                f"[{name} {json.dumps(args, ensure_ascii=False)}]\n{guarded[:2000]}"
            )
            writer({"sse_type": "tool_result", "name": name, "preview": guarded[:300], **extra})
            tool_messages.append(ToolMessage(content=guarded[:4000], tool_call_id=call_id))
        return {"messages": tool_messages}

    graph = StateGraph(MessagesState)
    graph.add_node("model", call_model)
    graph.add_node("tools", call_tools)
    graph.set_entry_point("model")
    graph.add_conditional_edges("model", route_after_model, {"tools": "tools", END: END})
    graph.add_edge("tools", "model")
    return graph.compile(checkpointer=checkpointer)


async def _salvage_final_answer(
    *,
    candidates: list[str],
    base_url: str,
    api_key: str,
    temperature: float,
    system_prompt: str,
    user_text: str,
    findings_texts: list[str],
    on_notice: Callable[[dict], None] | None = None,
    on_model: Callable[[str], None] | None = None,
) -> AsyncGenerator[dict, None]:
    """One final, tool-free streamed completion used to salvage a turn after
    the provider aborts mid-tool-loop (openai.APIError) or the graph hits
    its recursion cap (GraphRecursionError) — the LangGraph counterpart of
    chat.py's force_answer path. Flattens whatever tool output was gathered
    into plain-text research notes and asks the model, with no tools bound,
    to give its best final answer from those notes alone.

    Yields {"kind": "token", "content": str} for each streamed text chunk
    and {"kind": "usage", "tokens_in": int, "tokens_out": int} whenever the
    provider reports usage, so the caller can turn tokens into SSE frames
    and accumulate metering without this function touching SSE directly.

    `candidates` is the failover list (one entry when no chain is set): a
    model that fails or stays silent BEFORE its first token is skipped in
    favour of the next; once text has streamed the answer is committed to
    that model. `on_notice` receives a notice dict per switch and `on_model`
    the model that finally answered.
    """
    notes = "\n\n".join(findings_texts) if findings_texts else "No tool results were gathered."
    # Rules live in the system prompt and the notes ride on the user turn:
    # a trailing system message after the user turn was echoed verbatim by
    # Llama, which then invented content.
    salvage_messages = [
        SystemMessage(content=with_today(f"{system_prompt}\n\n{SALVAGE_RULES}")),
        HumanMessage(content=salvage_user_message(user_text, notes)),
    ]
    # No .bind_tools() call here — that's the whole point: strip tool
    # bindings so a strict provider cannot reject or re-attempt tool syntax.
    # The list was built when the run started; models refused since then
    # with a 429 go last, so this step starts on one that still answers.
    candidates = answering_first(candidates)
    total = len(candidates)
    for idx, name in enumerate(candidates):
        # A provider that said its daily allowance is used up would only
        # refuse again, after about 25 s, so it is skipped here.
        if idx > 0 and out_of_daily_quota(name):
            continue
        salvage_model = ChatOpenAI(
            model=name,
            base_url=base_url,
            api_key=api_key,
            temperature=temperature,
            streaming=not destream_models_match(name),
            stream_usage=True,
            max_tokens=salvage_max_tokens(name),
            timeout=get_settings().llm_read_timeout_seconds,
            max_retries=get_settings().llm_max_retries,
            stream_chunk_timeout=get_settings().llm_first_token_timeout_seconds,
        )
        # Buffer the whole answer (no token-by-token streaming) so an echoed
        # instruction block can be cut off before the user sees it.
        buffer: list[str] = []
        usage_events: list[dict] = []
        emitted = False
        finish_reason = None
        messages = [
            SystemMessage(content=salvage_system_text(name, salvage_messages[0].content)),
            salvage_messages[1],
        ]
        try:
            async for chunk in salvage_model.astream(messages):
                content = chunk.content
                if isinstance(content, str) and content:
                    buffer.append(content)
                metadata = getattr(chunk, "response_metadata", None) or {}
                finish_reason = metadata.get("finish_reason") or finish_reason
                usage = getattr(chunk, "usage_metadata", None)
                if usage:
                    usage_events.append(
                        {
                            "kind": "usage",
                            "tokens_in": usage.get("input_tokens") or 0,
                            "tokens_out": usage.get("output_tokens") or 0,
                        }
                    )
            raw = "".join(buffer)
            if not raw.strip():
                logger.warning(
                    "salvage model %s returned no text (finish_reason=%s)", name, finish_reason
                )
                if total > 1:
                    raise EmptyAnswerError(name)
            emitted = True
            yield {
                "kind": "token",
                "content": guard_salvage_answer(raw) if raw.strip() else SALVAGE_FALLBACK,
            }
            for evt in usage_events:
                yield evt
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            reason = retry_reason(exc)
            note_model_failure(name, reason, exc)
            if emitted or reason is None or total == 1:
                raise
            rest = candidates[idx + 1 :]
            answering = [n for n in rest if not out_of_daily_quota(n)]
            if not answering:
                if rest:
                    # Every model left has used up its daily allowance:
                    # answer in plain words now instead of collecting refusals.
                    yield {"kind": "token", "content": SALVAGE_FALLBACK}
                    return
                raise AllModelsBusyError(total) from exc
            if on_notice:
                nxt = answering[0]
                on_notice(switch_notice(name, reason, nxt, candidates.index(nxt) + 1, total))
            await asyncio.sleep(get_settings().llm_chain_backoff_seconds)
            continue
        if on_model:
            on_model(name)
        return


async def stream_chat_graph(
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
            history = list(reversed(recent))

            lc_messages: list = [SystemMessage(content=with_today(agent.system_prompt))]
            for m in history:
                if m.role == "user" and m.content:
                    lc_messages.append(HumanMessage(content=m.content))
                elif m.role == "assistant" and m.content:
                    lc_messages.append(AIMessage(content=m.content))
            lc_messages.append(HumanMessage(content=user_text))

            session.add(Message(conversation_id=conversation.id, role="user", content=user_text))
            await session.commit()
        except Exception:
            logger.exception("graph chat setup failed for conversation %s", conversation_id)
            yield _sse({"type": "error", "message": "Could not start the reply. Please try again."})
            return

        settings = get_settings()
        tool_log: list[dict] = []
        findings_texts: list[str] = []  # fuller tool output, for the salvage path
        started = time.monotonic()
        parts: list[str] = []
        tokens_in = tokens_out = 0
        errored = False
        interrupted: BaseException | None = None
        # Failover state: `run_state["model"]` is the model that produced the
        # latest answer; `notices` collects switch notices raised OUTSIDE the
        # graph (the salvage path) for the loop below to emit as SSE frames.
        run_state: dict = {}
        notices: list[dict] = []

        def drain_notices() -> list[str]:
            frames = [_sse(n) for n in notices]
            notices.clear()
            return frames

        def set_salvage_model(name: str) -> None:
            run_state["model"] = name

        async with McpToolbox(agent.mcp_servers or []) as mcp_toolbox:
            tool_specs = tool_specs_for_agent(agent.tools, mcp_toolbox.specs)

            models = build_candidate_models(agent.model, settings, agent.temperature, tool_specs)

            checkpointer = await get_checkpointer()
            graph = _build_graph(
                models,
                mcp_toolbox,
                tool_log,
                findings_texts,
                checkpointer,
                conversation.user_id,
                run_state,
                tool_specs,
            )
            # THREAD-ID TRAP: this runtime already loads the full
            # conversation history from the messages table and re-seeds it
            # as `lc_messages` on every turn (see above). LangGraph's
            # add_messages reducer APPENDS new input to whatever the
            # checkpointer already has for a thread_id — so if thread_id
            # were stable per-conversation, turn 2 would contain turn 1's
            # checkpointed messages PLUS the manually-reseeded history
            # again, duplicating messages and inflating token cost every
            # turn. Using a fresh, unique thread_id per turn keeps each
            # turn's graph execution durable in Postgres (satisfying the
            # "survives a restart/replica" requirement) without ever
            # accumulating cross-turn state in the checkpointer — the
            # messages table remains the single source of conversation
            # memory, unchanged from before this change.
            thread_id = f"{conversation_id}:{uuid.uuid4().hex}"
            config = {
                "configurable": {"thread_id": thread_id},
                "recursion_limit": RECURSION_LIMIT,
            }

            try:
                async for mode, payload in graph.astream(
                    {"messages": lc_messages},
                    config=config,
                    stream_mode=["messages", "custom"],
                ):
                    for frame in drain_notices():
                        yield frame
                    if mode == "custom":
                        sse_type = payload.get("sse_type")
                        if sse_type == "notice":
                            yield _sse({k: v for k, v in payload.items() if k != "sse_type"})
                        elif sse_type == "tool_call":
                            yield _sse(
                                {
                                    "type": "tool_call",
                                    "name": payload["name"],
                                    "arguments": payload["arguments"],
                                }
                            )
                        elif sse_type == "tool_result":
                            yield _sse(
                                {
                                    "type": "tool_result",
                                    "name": payload["name"],
                                    "preview": payload["preview"],
                                    **({"data": payload["data"]} if payload.get("data") else {}),
                                }
                            )
                        elif sse_type == "reset_answer":
                            if parts:
                                parts.clear()
                                yield _sse({"type": "reset_answer"})
                        elif sse_type == "guardrail":
                            yield _sse(
                                {
                                    "type": "guardrail",
                                    "tool": payload["tool"],
                                    "flags": payload["flags"],
                                }
                            )
                        continue

                    # mode == "messages": payload is (chunk, metadata); only
                    # the model node's own chunks are token output — the
                    # tools node never streams text through this channel.
                    chunk, metadata = payload
                    if metadata.get("langgraph_node") != "model":
                        continue
                    content = chunk.content
                    if isinstance(content, str) and content:
                        parts.append(content)
                        yield _sse({"type": "token", "content": content})
                    usage = getattr(chunk, "usage_metadata", None)
                    if usage:
                        tokens_in += usage.get("input_tokens") or 0
                        tokens_out += usage.get("output_tokens") or 0
            except (openai.APIError, GraphRecursionError) as exc:
                # Two ways a tool-calling turn can abort without a final
                # answer: the provider aborts the stream on a malformed tool
                # call (openai.APIError — e.g. Groq's "Parsing failed"), or
                # the model keeps calling tools until the graph's
                # recursion_limit trips (GraphRecursionError). Either way,
                # don't just report an error — salvage the turn the way
                # chat.py's force_answer path does: drop tool bindings and
                # ask the model for one final answer from the notes already
                # gathered.
                if isinstance(exc, GraphRecursionError):
                    logger.warning(
                        "graph tool loop hit recursion limit for conversation %s",
                        conversation_id,
                    )
                else:
                    logger.warning(
                        "provider error mid-run for %s; salvaging turn",
                        conversation_id,
                        exc_info=True,
                    )
                try:
                    async for evt in _salvage_final_answer(
                        candidates=[name for name, _ in models],
                        base_url=settings.free_llm_base_url,
                        api_key=settings.free_llm_key,
                        temperature=agent.temperature,
                        system_prompt=agent.system_prompt,
                        user_text=user_text,
                        findings_texts=findings_texts,
                        on_notice=notices.append,
                        on_model=set_salvage_model,
                    ):
                        for frame in drain_notices():
                            yield frame
                        if evt["kind"] == "token":
                            parts.append(evt["content"])
                            yield _sse({"type": "token", "content": evt["content"]})
                        else:
                            tokens_in += evt["tokens_in"]
                            tokens_out += evt["tokens_out"]
                except Exception as salvage_exc:
                    # Even the tool-free salvage completion failed — nothing
                    # left to recover, report it (sanitized, like every other
                    # provider-error path here).
                    errored = True
                    logger.exception(
                        "salvage completion failed for conversation %s", conversation_id
                    )
                    for frame in drain_notices():
                        yield frame
                    yield _sse({"type": "error", "message": friendly_error(salvage_exc)})
            except (asyncio.CancelledError, GeneratorExit) as exc:
                # Client disconnected mid-stream — persist the partial turn
                # below, then re-raise so the ASGI layer sees the cancellation.
                interrupted = exc
            except Exception as exc:
                # Full details go to the server log only — provider
                # exceptions can embed key fragments and internal URLs.
                errored = True
                logger.exception("graph run failed for conversation %s", conversation_id)
                yield _sse({"type": "error", "message": friendly_error(exc)})

        full_text = "".join(parts)
        latency_ms = int((time.monotonic() - started) * 1000)
        if tokens_out == 0 and full_text:
            # Provider sent no usage — rough estimate (~4 chars per token),
            # same fallback chat.py uses.
            tokens_out = max(1, len(full_text) // 4)
            tokens_in = max(1, sum(len(m.content or "") for m in lc_messages) // 4)

        used_model = run_state.get("model") or agent.model
        if full_text or tokens_out:
            # Every path lands here: normal finish, salvage after the
            # recursion limit, error after partial output, disconnect.
            await _persist_assistant_turn(
                session,
                conversation.id,
                content=full_text,
                tool_log=tool_log,
                model=used_model,
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                latency_ms=latency_ms,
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
