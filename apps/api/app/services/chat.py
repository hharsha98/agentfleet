"""Streaming chat with tool use: load agent + history, run the model in
rounds (answer → tool calls → tool results → answer …), persist both turns.

Every assistant message is metered (tokens, cost, latency) — the raw data
behind the cost dashboard and budget caps. Hardened per the 2026-07-10
adversarial review plus live failure testing: capped history replay,
sanitized error output, disconnect-safe metering, and a salvage path for
providers that abort the stream on malformed model tool calls.
"""

import asyncio
import contextlib
import json
import logging
import time
import uuid
from collections.abc import AsyncGenerator

import openai
from sqlalchemy import select

from app.costs import cost_usd
from app.db import SessionLocal
from app.models import Agent, Conversation, Message
from app.llm_resilience import (
    SALVAGE_RULES,
    friendly_error,
    guard_salvage_answer,
    model_label,
    notice_sink,
    resolved_model,
    salvage_user_message,
)
from app.providers import get_llm_client
from app.services.budget import check_budget
from app.services.guardrails import wrap_tool_output
from app.services.mcp_client import McpToolbox
from app.services.prompt_context import with_today
from app.services.skipped_tool import recover_tool_call
from app.services.tool_data import structured
from app.tools import run_tool, specs_for

logger = logging.getLogger(__name__)

# Newest turns win: cap what we replay to the provider so a long conversation
# cannot grow per-request token cost without bound (groundwork for P7 budgets).
MAX_HISTORY_MESSAGES = 30
# Hard stop for agentic loops — a model that keeps calling tools gets cut off.
MAX_TOOL_ROUNDS = 5

FINAL_ANSWER_NOTE = (
    "Tool access for this turn is finished. Give your best final answer now, "
    "using only the information gathered above. Cite any URLs already found. "
    "Do not request or mention tools."
)


def _content_text(content: object) -> str:
    """Coerce a streamed `delta.content` to plain text.

    The OpenAI wire format documents this as a string, but several providers
    behind an OpenAI-compatible gateway stream a LIST of content blocks
    instead. Passing that through unchecked broke a real workflow run in two
    places from this one site: `parts.append(list)` made the closing
    `"".join(parts)` raise "sequence item 0: expected str instance, list
    found", and the SSE payload made the orchestrator's `text +=` raise "can
    only concatenate str (not list) to str" — a task failure no retry could
    fix, since the next attempt meets the same provider shape.

    Unknown block shapes contribute nothing rather than a stringified repr:
    a stray "{'type': 'thinking'}" inside the user's answer is worse than
    dropping it.
    """
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        out: list[str] = []
        for block in content:
            if isinstance(block, str):
                out.append(block)
            elif isinstance(block, dict):
                text = block.get("text")
                if isinstance(text, str):
                    out.append(text)
        return "".join(out)
    return ""


def _sse(data: dict) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


async def stream_chat(
    conversation_id: uuid.UUID, user_text: str, model_override: str | None = None
) -> AsyncGenerator[str, None]:
    """`model_override`, when given, is used for THIS turn's provider call and
    its metering (tokens/cost recorded on the Message row and the "done"
    frame) instead of `agent.model` — e.g. self-heal escalation
    (services/orchestrator.py::_execute_task) routing a repair attempt to a
    stronger model. `None` (every existing caller) is unchanged behaviour:
    `agent.model` throughout, exactly as before this parameter existed."""
    async with SessionLocal() as session:
        try:
            conversation = await session.get(Conversation, conversation_id)
            if conversation is None:
                yield _sse({"type": "error", "message": "Conversation not found"})
                return
            agent = await session.get(Agent, conversation.agent_id)
            # The model actually used for this turn — overridden model, or
            # the agent's own. Every kwargs["model"]/cost_usd(...) call below
            # must use THIS, not agent.model directly, so a self-heal
            # escalation is both applied to the provider call and metered
            # accurately (see module docstring / _execute_task).
            model = model_override or agent.model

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

            llm_messages: list[dict] = [{"role": "system", "content": with_today(agent.system_prompt)}]
            llm_messages += [
                {"role": m.role, "content": m.content}
                for m in history
                if m.role in ("user", "assistant") and m.content
            ]
            llm_messages.append({"role": "user", "content": user_text})

            session.add(Message(conversation_id=conversation.id, role="user", content=user_text))
            await session.commit()
        except Exception:
            logger.exception("chat setup failed for conversation %s", conversation_id)
            yield _sse({"type": "error", "message": "Could not start the reply. Please try again."})
            return

        tool_specs = specs_for(agent.tools or [])
        tool_log: list[dict] = []
        findings_texts: list[str] = []  # fuller tool output, for forced-answer notes
        client = get_llm_client()
        # Failover notices ("X is busy, switched to Y") queue up here while a
        # completion call is being opened and are yielded as `notice` frames
        # right after it returns (or fails). ExitStack instead of a `with`
        # keeps the big loop below at its current indentation.
        notices: list[dict] = []
        sink_stack = contextlib.ExitStack()
        sink_stack.enter_context(notice_sink(notices.append))

        def drain_notices() -> list[str]:
            frames = [_sse(n) for n in notices]
            notices.clear()
            return frames

        started = time.monotonic()
        parts: list[str] = []
        tokens_in = tokens_out = 0
        errored = False
        interrupted: BaseException | None = None

        async with McpToolbox(agent.mcp_servers or []) as mcp_toolbox:
            tool_specs = tool_specs + mcp_toolbox.specs
            try:
                round_index = 0
                force_answer = False
                final_note_added = False
                rescued = False  # a skipped tool call is made for the model once per turn
                while round_index <= MAX_TOOL_ROUNDS:
                    if round_index == MAX_TOOL_ROUNDS:
                        force_answer = True
                    if force_answer and not final_note_added:
                        # Flatten tool traffic into plain text: reasoning models on
                        # strict providers keep emitting tool syntax as long as tool
                        # artifacts remain in history — a plain-chat request cannot
                        # be rejected for tool-call validation.
                        notes = (
                            "\n\n".join(findings_texts)
                            if findings_texts
                            else "No tool results were gathered."
                        )
                        llm_messages = [
                            m
                            for m in llm_messages
                            if m["role"] in ("system", "user", "assistant")
                            and not m.get("tool_calls")
                        ]
                        # Rules go into the system prompt and the notes onto the
                        # user's own turn; a trailing system message was echoed
                        # verbatim by some models, which then invented content.
                        llm_messages[0] = {
                            **llm_messages[0],
                            "content": f"{llm_messages[0]['content']}\n\n{SALVAGE_RULES}",
                        }
                        for i in range(len(llm_messages) - 1, -1, -1):
                            if llm_messages[i]["role"] == "user":
                                llm_messages[i] = {
                                    **llm_messages[i],
                                    "content": salvage_user_message(
                                        str(llm_messages[i]["content"]), notes
                                    ),
                                }
                                break
                        final_note_added = True

                    kwargs: dict = {
                        "model": model,
                        "messages": llm_messages,
                        "temperature": agent.temperature,
                        "stream": True,
                    }
                    if tool_specs and not force_answer:
                        kwargs["tools"] = tool_specs

                    round_text: list[str] = []
                    # Some routers repeat a usage object on EVERY chunk (only
                    # the final, empty-choices one is the true total): keep the
                    # last one per call instead of summing them.
                    final_usage = None  # from a chunk with empty choices
                    running_usage = None  # from chunks that still carry choices
                    pending: dict[int, dict] = {}
                    crashed = False
                    try:
                        try:
                            stream = await client.chat.completions.create(
                                **kwargs, stream_options={"include_usage": True}
                            )
                        except (TypeError, openai.BadRequestError):
                            # Only these mean "provider rejects stream_options" — anything
                            # else (auth, network) must propagate, not trigger a second call.
                            stream = await client.chat.completions.create(**kwargs)
                        for frame in drain_notices():
                            yield frame
                        # Stick with the model that just answered, so later tool
                        # rounds do not re-walk the models that already failed.
                        model = resolved_model() or model

                        async for chunk in stream:
                            if getattr(chunk, "usage", None):
                                if chunk.choices:
                                    running_usage = chunk.usage
                                else:
                                    final_usage = chunk.usage
                            delta = chunk.choices[0].delta if chunk.choices else None
                            if delta is None:
                                continue
                            delta_text = _content_text(delta.content)
                            if delta_text:
                                round_text.append(delta_text)
                                if not force_answer:
                                    parts.append(delta_text)
                                    yield _sse({"type": "token", "content": delta_text})
                            # Tool-call arguments stream in fragments — accumulate by index.
                            for tc in delta.tool_calls or []:
                                slot = pending.setdefault(
                                    tc.index, {"id": "", "name": "", "args": ""}
                                )
                                if tc.id:
                                    slot["id"] = tc.id
                                if tc.function and tc.function.name:
                                    slot["name"] = tc.function.name
                                if tc.function and tc.function.arguments:
                                    slot["args"] += tc.function.arguments
                        if force_answer:
                            # Buffered so an echoed instruction block can be
                            # cut off before the user sees it.
                            answer = guard_salvage_answer("".join(round_text))
                            parts.append(answer)
                            yield _sse({"type": "token", "content": answer})
                    except openai.APIError:
                        if force_answer:
                            raise  # nothing left to salvage — outer handler reports it
                        # Some providers (e.g. Groq) abort the stream when the model
                        # emits a malformed tool call. Execute the calls that DID
                        # complete, then force a text answer from their results.
                        logger.warning(
                            "provider error mid-round for %s; salvaging turn",
                            conversation_id,
                            exc_info=True,
                        )
                        crashed = True

                    call_usage = final_usage or running_usage
                    if call_usage is not None:
                        tokens_in += call_usage.prompt_tokens or 0
                        tokens_out += call_usage.completion_tokens or 0

                    # A model that only WROTE a tool call (SQL in a code block,
                    # a call as JSON text) gets it made for it, once per turn.
                    # The text that announced it is not part of the answer.
                    recovered = False
                    if not crashed and not pending and not force_answer and not rescued:
                        rescue = recover_tool_call(
                            "".join(round_text),
                            {s["function"]["name"] for s in tool_specs},
                            {e["name"] for e in tool_log},
                        )
                        if rescue:
                            rescued = recovered = True
                            pending[0] = {
                                "id": f"rescued-{uuid.uuid4().hex[:12]}",
                                "name": rescue["name"],
                                "args": json.dumps(rescue["arguments"]),
                            }
                            if parts:
                                parts.clear()
                                yield _sse({"type": "reset_answer"})

                    # Keep only complete, well-formed calls (garbled ones upset
                    # strict providers when replayed and cannot be executed anyway).
                    calls: list[dict] = []
                    for i in sorted(pending):
                        c = pending[i]
                        if not (c["name"] and c["id"]):
                            continue
                        try:
                            c["parsed_args"] = json.loads(c["args"] or "{}")
                        except json.JSONDecodeError:
                            continue
                        calls.append(c)

                    if not crashed and not pending:
                        break  # the model produced its final answer

                    if calls:
                        llm_messages.append(
                            {
                                "role": "assistant",
                                "content": None if recovered else "".join(round_text) or None,
                                "tool_calls": [
                                    {
                                        "id": c["id"],
                                        "type": "function",
                                        "function": {
                                            "name": c["name"],
                                            "arguments": json.dumps(c["parsed_args"]),
                                        },
                                    }
                                    for c in calls
                                ],
                            }
                        )
                        for c in calls:
                            args = c["parsed_args"]
                            yield _sse({"type": "tool_call", "name": c["name"], "arguments": args})
                            if c["name"].startswith("mcp_"):
                                result = await mcp_toolbox.call(c["name"], args)
                            else:
                                result = await run_tool(
                                    c["name"], args, user_id=conversation.user_id
                                )
                            raw_result = result
                            result, guardrail_hits = wrap_tool_output(result)
                            if guardrail_hits:
                                yield _sse(
                                    {
                                        "type": "guardrail",
                                        "tool": c["name"],
                                        "flags": guardrail_hits,
                                    }
                                )
                            # Complete data only for output the injection check passed.
                            data = (
                                None
                                if guardrail_hits
                                else structured(c["name"], raw_result, args)
                            )
                            tool_log.append(
                                {
                                    "name": c["name"],
                                    "arguments": args,
                                    "result_preview": result[:500],
                                    **({"data": data} if data else {}),
                                }
                            )
                            findings_texts.append(
                                f"[{c['name']} {json.dumps(args, ensure_ascii=False)}]\n"
                                f"{result[:2000]}"
                            )
                            yield _sse(
                                {
                                    "type": "tool_result",
                                    "name": c["name"],
                                    "preview": result[:300],
                                    **({"data": data} if data else {}),
                                }
                            )
                            llm_messages.append(
                                {"role": "tool", "tool_call_id": c["id"], "content": result[:4000]}
                            )

                    if crashed or not calls:
                        force_answer = True
                    round_index += 1
            except (asyncio.CancelledError, GeneratorExit) as exc:
                # Client disconnected mid-stream. Fall through to persist the
                # partial turn (tokens were consumed either way), then re-raise.
                interrupted = exc
            except Exception as exc:
                # Full details go to the server log ONLY — provider exceptions can
                # embed key fragments and internal URLs (review finding).
                errored = True
                logger.exception("provider stream failed for conversation %s", conversation_id)
                for frame in drain_notices():
                    yield frame
                yield _sse({"type": "error", "message": friendly_error(exc)})

        sink_stack.close()
        # The model that really answered (the chain may have swapped it).
        used_model = resolved_model() or model

        full_text = "".join(parts)
        latency_ms = int((time.monotonic() - started) * 1000)
        if tokens_out == 0 and full_text:
            # Provider sent no usage — rough estimate (~4 chars per token).
            tokens_out = max(1, len(full_text) // 4)
            tokens_in = max(1, sum(len(str(m.get("content") or "")) for m in llm_messages) // 4)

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
                logger.exception("failed to persist assistant turn for %s", conversation_id)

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
