"""Chat history endpoints: GET /conversations and GET /conversations/{id}."""

import datetime as dt
import uuid

from httpx import ASGITransport
from sqlalchemy import select

from app.db import SessionLocal, engine
from app.main import app
from app.models import Agent, Conversation, Message, User
from tests.conftest import RawAsyncClient, mint_token


def _client(email: str):
    return RawAsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Authorization": f"Bearer {mint_token(email=email)}"},
    )


async def _setup():
    """Two users, one agent; me has 4 conversations, other has 1."""
    me_email = f"hist-me-{uuid.uuid4().hex[:6]}@agentfleet.test"
    other_email = f"hist-other-{uuid.uuid4().hex[:6]}@agentfleet.test"
    base = dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc)
    async with SessionLocal() as session:
        me = User(email=me_email)
        other = User(email=other_email)
        session.add_all([me, other])
        await session.flush()
        agent = (await session.execute(select(Agent).limit(1))).scalars().first()

        def convo(user, title, minutes):
            return Conversation(
                user_id=user.id, agent_id=agent.id, title=title,
                created_at=base + dt.timedelta(minutes=minutes),
            )

        answered = convo(me, "Answered chat", 1)
        unanswered = convo(me, "Unanswered chat", 2)
        mission = convo(me, "[mission] Research", 3)
        long_one = convo(me, "Long chat", 4)
        theirs = convo(other, "Theirs", 5)
        session.add_all([answered, unanswered, mission, long_one, theirs])
        await session.flush()
        t0 = base
        session.add_all(
            [
                Message(conversation_id=answered.id, role="user", content="What is LangGraph?",
                        created_at=t0),
                Message(conversation_id=answered.id, role="tool", content="{}", created_at=t0 + dt.timedelta(seconds=1)),
                Message(conversation_id=answered.id, role="assistant", content="A graph library.",
                        model="m", tokens_in=3, tokens_out=4, latency_ms=50,
                        created_at=t0 + dt.timedelta(seconds=2)),
                Message(conversation_id=unanswered.id, role="user", content="Hello?", created_at=t0),
                Message(conversation_id=unanswered.id, role="assistant", content="   ",
                        created_at=t0 + dt.timedelta(seconds=1)),
                Message(conversation_id=mission.id, role="user", content="mission prompt", created_at=t0),
                Message(conversation_id=long_one.id, role="user", content="x" * 400, created_at=t0),
                Message(conversation_id=theirs.id, role="user", content="private", created_at=t0),
            ]
        )
        await session.commit()
        return {
            "me": me_email,
            "other": other_email,
            "agent_id": str(agent.id),
            "answered": str(answered.id),
            "theirs": str(theirs.id),
            "mission": str(mission.id),
        }


async def test_list_scoped_newest_first_without_missions() -> None:
    await engine.dispose()
    ids = await _setup()
    async with _client(ids["me"]) as client:
        res = await client.get("/api/v1/conversations")
        assert res.status_code == 200, res.text
        rows = res.json()
    assert [r["title"] for r in rows] == ["Long chat", "Unanswered chat", "Answered chat"]
    assert ids["theirs"] not in {r["id"] for r in rows}
    assert ids["mission"] not in {r["id"] for r in rows}

    by_title = {r["title"]: r for r in rows}
    assert len(by_title["Long chat"]["preview"]) == 140
    assert by_title["Long chat"]["preview"].endswith("…")
    answered = by_title["Answered chat"]
    assert answered["preview"] == "What is LangGraph?"
    assert answered["message_count"] == 2  # tool plumbing not counted
    assert answered["answered"] is True
    assert answered["agent_id"] == ids["agent_id"]
    assert by_title["Unanswered chat"]["answered"] is False  # blank assistant reply
    assert set(answered) == {
        "id", "agent_id", "title", "created_at", "preview", "message_count", "answered", "sample"
    }


async def test_list_filters_by_agent_and_limit() -> None:
    await engine.dispose()
    ids = await _setup()
    async with _client(ids["me"]) as client:
        one = (await client.get("/api/v1/conversations?limit=1")).json()
        assert [r["title"] for r in one] == ["Long chat"]
        none = (await client.get(f"/api/v1/conversations?agent_id={uuid.uuid4()}")).json()
        assert none == []
        same = (await client.get(f"/api/v1/conversations?agent_id={ids['agent_id']}")).json()
        assert len(same) == 3
        assert (await client.get("/api/v1/conversations?limit=51")).status_code == 422


async def test_a_chat_that_was_never_started_is_not_listed() -> None:
    """Someone pressed Start and left before the question arrived: there is nothing to open."""
    await engine.dispose()
    ids = await _setup()
    async with SessionLocal() as session:
        me = (await session.execute(select(User).where(User.email == ids["me"]))).scalar_one()
        session.add(Conversation(user_id=me.id, agent_id=uuid.UUID(ids["agent_id"]), title="New conversation"))
        await session.commit()
    async with _client(ids["me"]) as client:
        titles = [c["title"] for c in (await client.get("/api/v1/conversations")).json()]
        newest = (await client.get("/api/v1/conversations?limit=1")).json()
    assert titles == ["Long chat", "Unanswered chat", "Answered chat"]
    assert [c["title"] for c in newest] == ["Long chat"], "an empty chat must not use up the limit"


async def test_detail_returns_messages_and_hides_other_users() -> None:
    await engine.dispose()
    ids = await _setup()
    async with _client(ids["me"]) as client:
        res = await client.get(f"/api/v1/conversations/{ids['answered']}")
        assert res.status_code == 200, res.text
        body = res.json()
        assert [m["role"] for m in body["messages"]] == ["user", "tool", "assistant"]
        last = body["messages"][-1]
        assert last["content"] == "A graph library."
        assert (last["model"], last["tokens_in"], last["tokens_out"], last["latency_ms"]) == (
            "m", 3, 4, 50
        )
        assert set(last) == {
            "id", "role", "content", "tool_calls", "model", "tokens_in", "tokens_out",
            "latency_ms", "created_at",
        }
        assert (await client.get(f"/api/v1/conversations/{ids['theirs']}")).status_code == 404
        assert (await client.get(f"/api/v1/conversations/{uuid.uuid4()}")).status_code == 404


async def test_saved_tool_calls_keep_their_complete_data() -> None:
    await engine.dispose()
    ids = await _setup()
    table = {"kind": "table", "columns": ["n"], "rows": [[1], [2]], "row_count": 2, "truncated": False}
    async with SessionLocal() as session:
        message = (
            await session.execute(
                select(Message).where(
                    Message.conversation_id == uuid.UUID(ids["answered"]),
                    Message.role == "assistant",
                )
            )
        ).scalar_one()
        message.tool_calls = [
            {"name": "sql_query", "arguments": {"query": "select 1"}, "result_preview": "{}", "data": table}
        ]
        await session.commit()
    async with _client(ids["me"]) as client:
        res = await client.get(f"/api/v1/conversations/{ids['answered']}")
    assert res.status_code == 200
    saved = next(m for m in res.json()["messages"] if m["role"] == "assistant")
    assert saved["tool_calls"][0]["data"] == table
