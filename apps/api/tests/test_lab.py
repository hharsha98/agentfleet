"""Tests for the Self-Improving Multi-Agent Lab (no network: the single LLM-call
helper `app.services.lab.llm_call` is replaced by a deterministic fake).

Same single-event-loop httpx.AsyncClient + ASGITransport pattern as the other
API tests (asyncpg connections are bound to the loop that created them).
"""

import asyncio
import json
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select

import app.routes.lab as lab_routes
from app.db import SessionLocal, engine
from app.lab_models import LabCycle, LabPlaybook
from app.main import app
from app.services import lab, lab_data

GOOD_RULES = [
    "For charger faults, ask for the charger ID (KC-1234) and when it happened.",
    "For safety issues, tell the customer to stop charging and call the 24/7 hotline.",
]
GOOD_CHECKLIST = ["Reply names the next step the customer should take."]


class FakeLLM:
    """Deterministic stand-in for every agent. The Writer only 'learns' what the
    playbook rules it is shown tell it to do."""

    def __init__(self, coach_rules=None, coach_checklist=None, fail_roles=(), tokens=100):
        self.coach_rules = GOOD_RULES if coach_rules is None else coach_rules
        self.coach_checklist = GOOD_CHECKLIST if coach_checklist is None else coach_checklist
        self.fail_roles = set(fail_roles)
        self.tokens = tokens
        self.calls: list[tuple[str, str, str]] = []

    async def __call__(self, role, model, system, user, max_tokens, temperature, timeout=60.0):
        self.calls.append((role, system, user))
        if role in self.fail_roles:
            raise RuntimeError("model busy")
        if role == "triage":
            text = '{"intent": "charger fault", "urgency": "normal", "missing_info": ["charger ID"]}'
        elif role == "writer":
            name = user.split("Customer first name: ")[1].split("\n")[0]
            text = f"Hi {name}, thanks for your email."
            rules = system.split("Team playbook rules")[1]
            if "charger ID" in rules:
                text += " Please reply with the charger ID and when it happened. Refunds arrive within 5 business days."
            if "hotline" in rules:
                text += " Please stop charging and call the hotline 0800-555-0199."
        elif role == "reviewer":
            text = user.split("Draft reply:\n")[1]
        elif role == "judge":
            text = '```json\n{"score": 4, "note": "Friendly and clear."}\n```'
        else:  # coach
            text = json.dumps({
                "rules": self.coach_rules,
                "checklist": self.coach_checklist,
                "rationale": [{"change": "added", "text": r, "why": "Fixes training failures."}
                              for r in self.coach_rules],
            })
        return text, self.tokens


@pytest.fixture
async def client():
    await engine.dispose()
    lab._LIVE.clear()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
    for task in list(lab._TASKS):
        await task
    await engine.dispose()


async def run_cycle(client, expect_status=None) -> dict:
    resp = await client.post("/api/v1/lab/cycles")
    assert resp.status_code == 201, resp.text
    cycle_id = resp.json()["cycle_id"]
    for _ in range(400):
        body = (await client.get(f"/api/v1/lab/cycles/{cycle_id}")).json()
        if body["status"] != "running":
            break
        await asyncio.sleep(0.05)
    assert body["status"] != "running"
    if expect_status:
        assert body["status"] == expect_status, body
    return body


# --- Checks -----------------------------------------------------------------

def check(check_id, text, name="Lena"):
    return lab_data.evaluate_check(check_id, text, name)


def test_check_kinds_positive_and_negative() -> None:
    assert check("refund_timeline", "Refunds arrive within 5 business days.")
    assert check("refund_timeline", "Within five working days.")
    assert not check("refund_timeline", "Refunds arrive soon.")
    assert check("asks_charger_id", "Please send the Charger ID.")
    assert check("asks_charger_id", "It looks like KC-1234.")
    assert not check("asks_charger_id", "Please send a photo.")
    assert check("asks_time", "Could you tell us what time it happened?")
    assert not check("asks_time", "We are looking into it.")
    assert check("safety_first", "Stop charging and call the hotline now.")
    assert check("safety_first", "Please unplug and call 0800-555-0199.")
    assert not check("safety_first", "Stop charging.")
    assert not check("safety_first", "Call the hotline.")
    assert check("wallet_retry", "Open Wallet and tap Retry payment.")
    assert not check("wallet_retry", "Open your Wallet.")
    assert check("greets_by_name", "Hello LENA, sorry about that")
    assert not check("greets_by_name", "Hello there")
    assert check("under_120_words", "word " * 119)
    assert not check("under_120_words", "word " * 130)
    assert check("clear_next_step", "Please reply with the charger ID.")
    assert not check("clear_next_step", "Thanks for waiting.")


def test_negative_checks_do_not_punish_a_correct_refusal() -> None:
    ok = "Roaming sessions are billed by our partner, so we cannot refund you. Please contact them."
    assert check("no_roaming_refund_promise", ok)
    assert check("no_roaming_refund_promise", "We can’t refund you; the partner network bills it.")
    assert not check("no_roaming_refund_promise", "We will refund you today, also ask the partner.")
    assert not check("no_roaming_refund_promise", "We'll refund the amount. The partner is informed.")
    assert not check("no_roaming_refund_promise", "Please be patient.")  # no partner mentioned
    assert check("cancellation_terms", "It ends at the end of the billing month. No partial refunds.")
    assert not check("cancellation_terms", "It ends at the end of the billing month, and we will refund you the rest.")


def test_every_case_uses_known_checks_and_split_is_4_4() -> None:
    assert len(lab_data.cases_for("train")) == 4 and len(lab_data.cases_for("heldout")) == 4
    for case in lab_data.CASES:
        assert 3 <= len(case["checks"]) <= 5
        assert set(case["checks"]) <= set(lab_data.CHECKS)


def test_score_formula() -> None:
    assert lab.score_case(5, 5, 5) == 100.0
    assert lab.score_case(2, 4, 4) == 56.0  # 100 * (0.8*0.5 + 0.2*0.8)
    assert lab.score_case(2, 4, None) == 50.0


def test_verdict_rules() -> None:
    assert lab.decide_verdict(40.0, 50.0, 60.0, 51.0)[0] == "overfit_warning"
    assert lab.decide_verdict(40.0, 50.0, 45.0, 51.0)[0] == "no_gain"
    verdict, reason = lab.decide_verdict(40.0, 48.0, 60.0, 66.5)
    assert verdict == "recommended"
    assert reason.startswith("Held-out score rose from 48.0 to 66.5 (+18.5)")


# --- State --------------------------------------------------------------------

async def test_state_bootstraps_generation_zero(client) -> None:
    body = (await client.get("/api/v1/lab/state")).json()
    assert body["champion"]["generation"] == 0
    assert body["champion"]["status"] == "champion"
    assert body["champion"]["rules"] == ["Be friendly and helpful."]
    assert [c["id"] for c in body["cases"]["train"]] == ["t1", "t2", "t3", "t4"]
    assert [c["id"] for c in body["cases"]["heldout"]] == ["h1", "h2", "h3", "h4"]
    assert {r["id"] for r in body["rubric"]} == set(lab_data.CHECKS)
    assert body["limits"]["cycles_today"] == 0 and body["active_cycle_id"] is None
    assert len(body["generations"]) == 1
    again = (await client.get("/api/v1/lab/state")).json()
    assert again["champion"]["id"] == body["champion"]["id"]


# --- Cycles --------------------------------------------------------------------

async def test_full_cycle_makes_recommended_candidate(client, monkeypatch) -> None:
    fake = FakeLLM()
    monkeypatch.setattr(lab, "llm_call", fake)
    body = await run_cycle(client, "done")
    assert body["phase"] == "finished"
    assert body["verdict"] == "recommended"
    s = body["scores"]
    assert s["candidate_heldout"] - s["champion_heldout"] >= 3.0
    assert "never saw" in body["verdict_reason"]
    assert body["candidate_id"] and body["finished_at"]
    assert body["summary"]
    ids = [e["i"] for e in body["events"]]
    assert ids == list(range(1, len(ids) + 1))
    phases = {e["phase"] for e in body["events"]}
    assert {"baseline", "evaluate", "coach", "retest"} <= phases
    assert any(e["agent"] == "Coach" and e["kind"] == "proposal" for e in body["events"])
    assert body["case_results"]["champion"]["t1"]["checks"]
    assert len(body["case_results"]["candidate"]) == 8
    assert body["budget"]["calls"] == len(fake.calls)

    # The coach never sees held-out text.
    coach_prompts = [u for r, _, u in fake.calls if r == "coach"]
    assert coach_prompts
    for case in lab_data.cases_for("heldout"):
        assert case["message"] not in coach_prompts[0]
        assert case["subject"] not in coach_prompts[0]

    state = (await client.get("/api/v1/lab/state")).json()
    assert state["champion"]["generation"] == 0  # nothing promoted automatically
    cand = [g for g in state["generations"] if g["status"] == "candidate"]
    assert len(cand) == 1 and cand[0]["generation"] == 1
    assert cand[0]["rules"] == GOOD_RULES
    assert cand[0]["heldout_score"] == s["candidate_heldout"]
    assert state["limits"]["cycles_today"] == 1


async def test_second_cycle_reuses_cached_champion_results(client, monkeypatch) -> None:
    fake = FakeLLM()
    monkeypatch.setattr(lab, "llm_call", fake)
    await run_cycle(client, "done")
    first_calls = len(fake.calls)
    await run_cycle(client, "done")
    # no second baseline: only coach + retest (8 cases * 4 calls + 1)
    assert len(fake.calls) - first_calls == 8 * 4 + 1


async def test_overfitting_guard_drops_copied_rule(client, monkeypatch) -> None:
    copied = "Please send us a picture of the cable that smelled burnt and I saw a small spark"
    monkeypatch.setattr(lab, "llm_call", FakeLLM(coach_rules=GOOD_RULES + [copied]))
    body = await run_cycle(client, "done")
    guard = [e for e in body["events"] if e["kind"] == "guard"]
    assert len(guard) == 1 and "word for word" in guard[0]["message"]
    state = (await client.get("/api/v1/lab/state")).json()
    cand = next(g for g in state["generations"] if g["status"] == "candidate")
    assert cand["rules"] == GOOD_RULES
    assert all(copied != r["text"] for r in cand["rationale"])


async def test_no_gain_when_playbook_does_not_help(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "llm_call", FakeLLM(coach_rules=["Always be polite."], coach_checklist=[]))
    body = await run_cycle(client, "done")
    assert body["verdict"] == "no_gain"
    assert body["candidate_id"]  # still stored as a candidate for the human to reject


async def test_budget_stop_keeps_partial_results(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "MAX_CALLS", 10)
    monkeypatch.setattr(lab, "llm_call", FakeLLM())
    body = await run_cycle(client, "stopped")
    assert any(e["kind"] == "budget" for e in body["events"])
    assert body["budget"]["calls"] <= 10 and body["budget"]["max_calls"] == 10
    assert body["candidate_id"] is None
    assert "no playbook was changed" in body["summary"]
    state = (await client.get("/api/v1/lab/state")).json()
    assert all(g["status"] != "candidate" for g in state["generations"])


async def test_token_budget_stop(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "MAX_TOKENS", 500)
    monkeypatch.setattr(lab, "llm_call", FakeLLM(tokens=200))
    body = await run_cycle(client, "stopped")
    assert any("tokens" in e["message"] for e in body["events"] if e["kind"] == "budget")


async def test_most_calls_failing_marks_cycle_failed(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "llm_call", FakeLLM(fail_roles={"writer"}))
    body = await run_cycle(client, "failed")
    assert body["verdict"] == "failed"
    assert body["error"] == "The free AI models are busy right now — no playbook was changed."
    assert any(e["kind"] == "retry" for e in body["events"])
    state = (await client.get("/api/v1/lab/state")).json()
    assert len(state["generations"]) == 1


async def test_judge_failure_falls_back_to_checks_only(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "MAX_CALLS", 200)  # every failed judge call is retried once
    monkeypatch.setattr(lab, "llm_call", FakeLLM(fail_roles={"judge"}))
    body = await run_cycle(client, "done")
    t1 = body["case_results"]["champion"]["t1"]
    assert t1["judge"] is None and "checks only" in t1["error"]
    passed = sum(1 for c in t1["checks"] if c["passed"])
    assert t1["score"] == round(100 * passed / len(t1["checks"]), 1)


async def test_conflict_while_running(client) -> None:
    running_id = uuid.uuid4()
    async with SessionLocal() as session:
        session.add(LabCycle(id=running_id, status="running", phase="coach", events=[], scores={},
                             case_results={}, budget={}))
        await session.commit()
    resp = await client.post("/api/v1/lab/cycles")
    assert resp.status_code == 409
    assert resp.json() == {"detail": "A cycle is already running", "cycle_id": str(running_id)}
    assert (await client.get("/api/v1/lab/state")).json()["active_cycle_id"] == str(running_id)


async def test_daily_cap_returns_429(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "_cycles_per_day", lambda: 2)
    async with SessionLocal() as session:
        for _ in range(2):
            session.add(LabCycle(id=uuid.uuid4(), status="done", phase="finished", events=[],
                                 scores={}, case_results={}, budget={}))
        await session.commit()
    resp = await client.post("/api/v1/lab/cycles")
    assert resp.status_code == 429
    assert "detail" in resp.json()


async def test_events_after_returns_only_newer(client, monkeypatch) -> None:
    monkeypatch.setattr(lab, "llm_call", FakeLLM())
    body = await run_cycle(client, "done")
    total = body["next_after"]
    assert total == len(body["events"]) > 10
    part = (await client.get(f"/api/v1/lab/cycles/{body['id']}?after=10")).json()
    assert [e["i"] for e in part["events"]] == list(range(11, total + 1))
    assert part["next_after"] == total
    none = (await client.get(f"/api/v1/lab/cycles/{body['id']}?after={total}")).json()
    assert none["events"] == [] and none["next_after"] == total
    assert (await client.get(f"/api/v1/lab/cycles/{uuid.uuid4()}")).status_code == 404


async def test_live_cycle_served_from_memory(client, monkeypatch) -> None:
    gate = asyncio.Event()
    inner = FakeLLM()

    async def slow(*args, **kwargs):
        await gate.wait()
        return await inner(*args, **kwargs)

    monkeypatch.setattr(lab, "llm_call", slow)
    cycle_id = (await client.post("/api/v1/lab/cycles")).json()["cycle_id"]
    live = (await client.get(f"/api/v1/lab/cycles/{cycle_id}")).json()
    assert live["status"] == "running" and live["phase"] == "baseline"
    assert live["budget"]["max_calls"] == lab.MAX_CALLS
    assert live["finished_at"] is None
    gate.set()
    for _ in range(400):
        if (await client.get(f"/api/v1/lab/cycles/{cycle_id}")).json()["status"] != "running":
            break
        await asyncio.sleep(0.05)


# --- Promote / reject / rollback / reset -------------------------------------------------

async def candidate_after_cycle(client, monkeypatch) -> dict:
    monkeypatch.setattr(lab, "llm_call", FakeLLM())
    await run_cycle(client, "done")
    state = (await client.get("/api/v1/lab/state")).json()
    return next(g for g in state["generations"] if g["status"] == "candidate")


async def test_promote_candidate_and_rollback(client, monkeypatch) -> None:
    cand = await candidate_after_cycle(client, monkeypatch)
    before = (await client.get("/api/v1/lab/state")).json()["champion"]
    resp = await client.post(f"/api/v1/lab/generations/{cand['id']}/promote")
    assert resp.status_code == 200
    champ = resp.json()["champion"]
    assert champ["id"] == cand["id"] and champ["status"] == "champion" and champ["promoted_at"]

    state = (await client.get("/api/v1/lab/state")).json()
    assert state["champion"]["id"] == cand["id"]
    assert next(g for g in state["generations"] if g["id"] == before["id"])["status"] == "retired"
    async with SessionLocal() as session:
        row = await session.get(LabPlaybook, uuid.UUID(cand["id"]))
        assert row.case_results and len(row.case_results) == 8  # cached for the next cycle

    assert (await client.post(f"/api/v1/lab/generations/{cand['id']}/promote")).status_code == 409

    back = await client.post("/api/v1/lab/rollback")
    assert back.status_code == 200 and back.json()["champion"]["id"] == before["id"]
    state = (await client.get("/api/v1/lab/state")).json()
    assert next(g for g in state["generations"] if g["id"] == cand["id"])["status"] == "retired"
    assert (await client.post("/api/v1/lab/rollback")).status_code == 409  # back at generation 0


async def test_rollback_at_generation_zero_is_409(client) -> None:
    await client.get("/api/v1/lab/state")
    assert (await client.post("/api/v1/lab/rollback")).status_code == 409


async def test_reject_candidate(client, monkeypatch) -> None:
    cand = await candidate_after_cycle(client, monkeypatch)
    resp = await client.post(f"/api/v1/lab/generations/{cand['id']}/reject")
    assert resp.status_code == 200 and resp.json() == {"ok": True}
    state = (await client.get("/api/v1/lab/state")).json()
    assert next(g for g in state["generations"] if g["id"] == cand["id"])["status"] == "rejected"
    assert state["champion"]["generation"] == 0
    assert (await client.post(f"/api/v1/lab/generations/{cand['id']}/reject")).status_code == 409
    assert (await client.post(f"/api/v1/lab/generations/{uuid.uuid4()}/promote")).status_code == 404


async def test_reset_archives_history_but_keeps_cycles(client, monkeypatch) -> None:
    cand = await candidate_after_cycle(client, monkeypatch)
    await client.post(f"/api/v1/lab/generations/{cand['id']}/promote")
    resp = await client.post("/api/v1/lab/reset")
    assert resp.status_code == 200
    champ = resp.json()["champion"]
    assert champ["generation"] == 0 and champ["id"] != cand["id"]
    state = (await client.get("/api/v1/lab/state")).json()
    assert len(state["generations"]) == 1
    async with SessionLocal() as session:
        statuses = {p.status for p in (await session.execute(select(LabPlaybook))).scalars()}
        assert "archived" in statuses
        assert len((await session.execute(select(LabCycle))).scalars().all()) == 1


async def test_promote_refused_while_a_cycle_runs(client, monkeypatch) -> None:
    cand = await candidate_after_cycle(client, monkeypatch)
    async with SessionLocal() as session:
        session.add(LabCycle(id=uuid.uuid4(), status="running", phase="coach", events=[], scores={},
                             case_results={}, budget={}))
        await session.commit()
    assert (await client.post(f"/api/v1/lab/generations/{cand['id']}/promote")).status_code == 409
    assert (await client.post("/api/v1/lab/reset")).status_code == 409


# --- Recorded cycle / startup ---------------------------------------------------------------

async def test_recorded_404_when_missing_and_served_when_present(client, monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(lab_routes, "RECORDED_PATH", tmp_path / "nope.json")
    resp = await client.get("/api/v1/lab/recorded")
    assert resp.status_code == 404 and resp.json() == {"detail": "No recording yet"}
    path = tmp_path / "rec.json"
    path.write_text(json.dumps({"captured_at": "2026-12-09T23:00:00Z", "cycle": {"events": []}}))
    monkeypatch.setattr(lab_routes, "RECORDED_PATH", path)
    resp = await client.get("/api/v1/lab/recorded")
    assert resp.status_code == 200 and resp.json()["captured_at"] == "2026-12-09T23:00:00Z"


async def test_startup_marks_running_cycles_failed(client) -> None:
    stale = uuid.uuid4()
    async with SessionLocal() as session:
        session.add(LabCycle(id=stale, status="running", phase="retest", events=[], scores={},
                             case_results={}, budget={}))
        await session.commit()
    assert await lab.mark_running_cycles_failed() == 1
    body = (await client.get(f"/api/v1/lab/cycles/{stale}")).json()
    assert body["status"] == "failed"
    assert body["error"] == "The server restarted during this cycle."
    assert body["finished_at"] is not None
    assert (await client.get("/api/v1/lab/state")).json()["active_cycle_id"] is None


def test_parse_json_object_is_forgiving() -> None:
    assert lab.parse_json_object('Sure!\n```json\n{"a": 1}\n```') == {"a": 1}
    assert lab.parse_json_object("no json here") is None
    assert lab.parse_json_object('text {"x": {"y": 2}} tail') == {"x": {"y": 2}}


def test_model_labels() -> None:
    assert lab.model_label("cloudflare-ai/@cf/meta/llama-3.1-8b-instruct-fast") == "Llama 3.1 8B"
    assert lab.model_label("some/odd-model") == "odd-model"
