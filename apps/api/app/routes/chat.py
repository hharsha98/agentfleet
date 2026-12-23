import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import current_user
from app.config import get_settings
from app.db import free_connection, get_session
from app.models import Agent, Conversation, Message, User
from app.ownership import is_visible
from app.ratelimit import chat_limit, limiter
from app.services.sample_data import is_sample_text
from app.schemas import (
    ConversationCreate,
    ConversationDetailOut,
    ConversationMessageOut,
    ConversationOut,
    ConversationSummaryOut,
    MessageIn,
)
from app.services.chat import stream_chat
from app.services.graph_runtime import stream_chat_graph
from app.services.pydantic_runtime import stream_chat_pydantic

router = APIRouter()


@router.post("", response_model=ConversationOut, status_code=201)
async def create_conversation(
    payload: ConversationCreate,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> Conversation:
    agent = await session.get(Agent, payload.agent_id)
    if agent is None or not is_visible(agent, user, builtin=True):
        raise HTTPException(status_code=404, detail="Agent not found")
    conversation = Conversation(agent_id=agent.id, user_id=user.id)
    session.add(conversation)
    await session.commit()
    await session.refresh(conversation)
    return conversation


# Throwaway conversations the orchestrator creates for mission tasks start
# with this prefix (services/orchestrator.py); they are not chat history.
MISSION_TITLE_PREFIX = "[mission] "
PREVIEW_CHARS = 140


@router.get("", response_model=list[ConversationSummaryOut])
async def list_conversations(
    agent_id: uuid.UUID | None = None,
    limit: int = Query(default=20, ge=1, le=50),
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> list[ConversationSummaryOut]:
    """The caller's own chats, newest first, without mission-task chats and empty ones."""
    stmt = select(Conversation).where(
        Conversation.user_id == user.id,
        ~Conversation.title.startswith(MISSION_TITLE_PREFIX, autoescape=True),
        # Started and left before the question arrived: nothing to open.
        select(Message.id).where(Message.conversation_id == Conversation.id).exists(),
    )
    if agent_id is not None:
        stmt = stmt.where(Conversation.agent_id == agent_id)
    conversations = (
        (await session.execute(stmt.order_by(Conversation.created_at.desc(), Conversation.id).limit(limit)))
        .scalars()
        .all()
    )
    if not conversations:
        return []
    ids = [c.id for c in conversations]

    counts = {
        cid: (n, answered)
        for cid, n, answered in (
            await session.execute(
                select(
                    Message.conversation_id,
                    func.count(Message.id).filter(Message.role.in_(("user", "assistant"))),
                    func.coalesce(
                        func.max(
                            case(
                                (
                                    (Message.role == "assistant")
                                    & (func.length(func.trim(Message.content)) > 0),
                                    1,
                                ),
                                else_=0,
                            )
                        ),
                        0,
                    ),
                )
                .where(Message.conversation_id.in_(ids))
                .group_by(Message.conversation_id)
            )
        ).all()
    }
    first_user = {}
    for m in (
        (
            await session.execute(
                select(Message)
                .where(Message.conversation_id.in_(ids), Message.role == "user")
                .order_by(Message.created_at, Message.id)
            )
        )
        .scalars()
        .all()
    ):
        first_user.setdefault(m.conversation_id, m.content)

    out = []
    for c in conversations:
        n, answered = counts.get(c.id, (0, 0))
        preview = " ".join((first_user.get(c.id) or "").split())
        if len(preview) > PREVIEW_CHARS:
            preview = preview[: PREVIEW_CHARS - 1] + "…"
        out.append(
            ConversationSummaryOut(
                id=c.id,
                agent_id=c.agent_id,
                title=c.title,
                created_at=c.created_at,
                preview=preview,
                message_count=n,
                answered=bool(answered),
                sample=is_sample_text(c.title),
            )
        )
    return out


@router.get("/{conversation_id}", response_model=ConversationDetailOut)
async def get_conversation(
    conversation_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> ConversationDetailOut:
    conversation = await session.get(Conversation, conversation_id)
    if conversation is None or conversation.user_id != user.id:
        raise HTTPException(status_code=404, detail="Conversation not found")
    messages = (
        (
            await session.execute(
                select(Message)
                .where(Message.conversation_id == conversation.id)
                .order_by(Message.created_at, Message.id)
            )
        )
        .scalars()
        .all()
    )
    return ConversationDetailOut(
        id=conversation.id,
        agent_id=conversation.agent_id,
        title=conversation.title,
        created_at=conversation.created_at,
        messages=[ConversationMessageOut.model_validate(m) for m in messages],
    )


@router.post("/{conversation_id}/messages")
@limiter.limit(chat_limit)
async def send_message(
    request: Request,
    conversation_id: uuid.UUID,
    payload: MessageIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(current_user),
) -> StreamingResponse:
    conversation = await session.get(Conversation, conversation_id)
    if conversation is None or not is_visible(conversation, user):
        raise HTTPException(status_code=404, detail="Conversation not found")
    agent = await session.get(Agent, conversation.agent_id)
    # The generator opens its own DB session: it outlives this handler's one.
    # Runtime dispatch (single point): a per-agent choice (Agent.runtime,
    # Phase 10 M / ARCHITECTURE.md ADR-001) takes priority — "pydantic-ai"
    # routes to services/pydantic_runtime.py. Every other agent (runtime
    # defaults to "langgraph") falls through to the existing process-wide
    # env switch (Settings.agent_runtime / AGENT_RUNTIME): LangGraph is the
    # default, the original hand-built loop is the documented fallback.
    settings = get_settings()
    if agent.runtime == "pydantic-ai":
        runner = stream_chat_pydantic
    elif settings.agent_runtime == "langgraph":
        runner = stream_chat_graph
    else:
        runner = stream_chat
    await free_connection(session)
    return StreamingResponse(
        runner(conversation_id, payload.content),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
