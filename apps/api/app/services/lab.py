"""Engine of the Self-Improving Multi-Agent Lab.

One *cycle* = baseline (cached) -> coach -> retest -> verdict. A team of three
agents (Triage, Writer, Reviewer) answers eight customer emails, an Evaluator
scores the replies, and a Coach proposes a better playbook after reading only
the TRAINING failures. The candidate playbook is re-tested on all eight emails
(four of them held out: the coach never saw them). Nothing is promoted
automatically; a human clicks Promote.

Safety nets, all enforced in code (not in prompts):
- a hard budget per cycle (LLM calls, tokens, seconds),
- one cycle at a time, and a daily cap,
- an overfitting guard that drops coach rules copied from a training email,
- held-out emails are never put into the coach's prompt.

Cycles run as in-process asyncio tasks (same idea as the missions queue).
"""

import asyncio
import json
import logging
import re
import time
import uuid
from datetime import datetime, timezone

from sqlalchemy import func, select, update

from app.config import get_settings
from app.db import SessionLocal
from app.lab_models import LabCycle, LabPlaybook
from app.providers import get_llm_client
from app.services import lab_data

logger = logging.getLogger("app.lab")

# One full first cycle is about 65 calls (baseline 32 + coach + retest 32), so the
# ceiling leaves room for a few retries.
MAX_CALLS = 80
MAX_TOKENS = 80_000
MAX_SECONDS = 240
CONCURRENCY = 3
BUSY_MESSAGE = "The free AI models are busy right now — no playbook was changed."
RESTART_MESSAGE = "The server restarted during this cycle."


class BudgetStop(Exception):
    """A budget limit was hit; the cycle stops cleanly."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


class CycleFailed(Exception):
    """The cycle cannot continue (friendly message)."""


class LLMError(Exception):
    """One LLM call failed even after its retry."""


class LabError(Exception):
    """Mapped to an HTTP error by the route layer."""

    def __init__(self, status: int, detail: str, extra: dict | None = None):
        super().__init__(detail)
        self.status = status
        self.detail = detail
        self.extra = extra or {}


# --- Settings ---------------------------------------------------------------

def _models() -> dict[str, str]:
    s = get_settings()
    default = s.default_model
    return {
        "team": getattr(s, "lab_team_model", "") or default,
        "coach": getattr(s, "lab_coach_model", "") or getattr(s, "planner_model", "") or default,
        "judge": getattr(s, "lab_judge_model", "") or default,
    }


def _cycles_per_day() -> int:
    return int(getattr(get_settings(), "lab_cycles_per_day", 20) or 20)


_LABELS = {
    "@cf/meta/llama-3.3-70b-instruct-fp8-fast": "Llama 3.3 70B",
    "@cf/mistralai/mistral-small-3.1-24b-instruct": "Mistral Small 3.1",
    "@cf/meta/llama-4-scout-17b-16e-instruct": "Llama 4 Scout",
    "nvidia/nemotron-3.5-lightning:free": "Nemotron 3.5 Lightning",
    "@cf/meta/llama-3.1-8b-instruct-fast": "Llama 3.1 8B",
    "auto/best-chat": "OmniRoute auto",
}


def model_label(model_id: str) -> str:
    for key, label in _LABELS.items():
        if model_id.endswith(key):
            return label
    return model_id.rsplit("/", 1)[-1]


# --- The single LLM-call helper (tests replace this) --------------------------

async def llm_call(
    role: str, model: str, system: str, user: str, max_tokens: int, temperature: float,
    timeout: float = 60.0,
) -> tuple[str, int]:
    """One chat completion. Returns (text, tokens used). `role` is only a label
    (triage | writer | reviewer | judge | coach) so tests can fake each agent."""
    client = get_llm_client()
    response = await asyncio.wait_for(
        client.chat.completions.create(
            model=model,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            max_tokens=max_tokens,
            temperature=temperature,
        ),
        timeout=timeout,
    )
    text = response.choices[0].message.content or ""
    usage = getattr(response, "usage", None)
    tokens = int(getattr(usage, "total_tokens", 0) or 0)
    if not tokens:
        tokens = (len(system) + len(user) + len(text)) // 4
    return text, tokens


# --- Budget -------------------------------------------------------------------

class Budget:
    def __init__(self) -> None:
        self.calls = 0
        self.tokens = 0
        self.t0 = time.monotonic()

    @property
    def seconds(self) -> float:
        return time.monotonic() - self.t0

    def check(self) -> None:
        if self.calls >= MAX_CALLS:
            raise BudgetStop(f"limit of {MAX_CALLS} AI calls")
        if self.tokens >= MAX_TOKENS:
            raise BudgetStop(f"limit of {MAX_TOKENS:,} tokens")
        if self.seconds >= MAX_SECONDS:
            raise BudgetStop(f"limit of {MAX_SECONDS} seconds")

    def remaining_seconds(self) -> float:
        return MAX_SECONDS - self.seconds

    def as_dict(self) -> dict:
        return {
            "calls": self.calls, "tokens": self.tokens, "seconds": int(self.seconds),
            "max_calls": MAX_CALLS, "max_tokens": MAX_TOKENS, "max_seconds": MAX_SECONDS,
        }


# --- Live cycle state ---------------------------------------------------------

def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


class Cycle:
    """In-memory state of one cycle (mirrors a `lab_cycles` row)."""

    def __init__(self, cycle_id: uuid.UUID, created_at: datetime):
        self.id = cycle_id
        self.created_at = created_at
        self.t0 = time.monotonic()
        self.status = "running"
        self.phase = "baseline"
        self.champion_id: uuid.UUID | None = None
        self.candidate_id: uuid.UUID | None = None
        self.events: list[dict] = []
        self.scores: dict = {
            "champion_train": None, "champion_heldout": None,
            "candidate_train": None, "candidate_heldout": None,
        }
        self.case_results: dict = {"champion": {}, "candidate": {}}
        self.budget = Budget()
        self.budget_snapshot: dict = self.budget.as_dict()
        self.verdict: str | None = None
        self.verdict_reason: str | None = None
        self.summary: str | None = None
        self.error: str | None = None
        self.finished_at: datetime | None = None

    def elapsed_ms(self) -> int:
        if self.finished_at is not None:
            return int((self.finished_at - self.created_at).total_seconds() * 1000)
        return int((time.monotonic() - self.t0) * 1000)

    def emit(
        self, agent: str, kind: str, message: str, *,
        case_id: str | None = None, detail: dict | None = None, phase: str | None = None,
    ) -> None:
        self.events.append({
            "i": len(self.events) + 1,
            "t": datetime.now(timezone.utc).isoformat(),
            "elapsed_ms": self.elapsed_ms(),
            "phase": phase or self.phase,
            "agent": agent,
            "case_id": case_id,
            "kind": kind,
            "message": message,
            "detail": detail,
        })

    def to_dict(self, after: int = 0) -> dict:
        running = self.status == "running"
        budget = self.budget.as_dict() if running else self.budget_snapshot
        return {
            "id": str(self.id),
            "status": self.status,
            "phase": self.phase,
            "started_at": _iso(self.created_at),
            "finished_at": _iso(self.finished_at),
            "elapsed_ms": self.elapsed_ms(),
            "events": [e for e in self.events if e["i"] > after],
            "next_after": self.events[-1]["i"] if self.events else after,
            "champion_id": str(self.champion_id) if self.champion_id else None,
            "candidate_id": str(self.candidate_id) if self.candidate_id else None,
            "scores": self.scores,
            "verdict": self.verdict,
            "verdict_reason": self.verdict_reason,
            "case_results": self.case_results,
            "budget": budget,
            "summary": self.summary,
            "error": self.error,
            "recorded": False,
        }


# Cycles that are running right now, by id. Cleared when a cycle finishes.
_LIVE: dict[uuid.UUID, Cycle] = {}
_TASKS: set[asyncio.Task] = set()
_start_lock = asyncio.Lock()


def _row_to_dict(row: LabCycle, after: int = 0) -> dict:
    events = list(row.events or [])
    finished = row.finished_at
    elapsed = int(((finished or datetime.now(timezone.utc)) - row.created_at).total_seconds() * 1000)
    return {
        "id": str(row.id),
        "status": row.status,
        "phase": row.phase,
        "started_at": _iso(row.created_at),
        "finished_at": _iso(finished),
        "elapsed_ms": elapsed,
        "events": [e for e in events if e["i"] > after],
        "next_after": events[-1]["i"] if events else after,
        "champion_id": str(row.champion_id) if row.champion_id else None,
        "candidate_id": str(row.candidate_id) if row.candidate_id else None,
        "scores": row.scores or {},
        "verdict": row.verdict,
        "verdict_reason": row.verdict_reason,
        "case_results": row.case_results or {},
        "budget": row.budget or {},
        "summary": row.summary,
        "error": row.error,
        "recorded": False,
    }


async def persist(cycle: Cycle) -> None:
    budget = cycle.budget.as_dict() if cycle.status == "running" else cycle.budget_snapshot
    async with SessionLocal() as session:
        row = await session.get(LabCycle, cycle.id)
        if row is None:
            return
        row.status = cycle.status
        row.phase = cycle.phase
        row.champion_id = cycle.champion_id
        row.candidate_id = cycle.candidate_id
        row.events = list(cycle.events)
        row.scores = dict(cycle.scores)
        row.case_results = json.loads(json.dumps(cycle.case_results))
        row.budget = budget
        row.verdict = cycle.verdict
        row.verdict_reason = cycle.verdict_reason
        row.summary = cycle.summary
        row.error = cycle.error
        row.finished_at = cycle.finished_at
        await session.commit()


async def _set_phase(cycle: Cycle, phase: str, summary: str) -> None:
    cycle.phase = phase
    cycle.summary = summary
    await persist(cycle)


# --- Playbooks ----------------------------------------------------------------

def playbook_dict(pb: LabPlaybook) -> dict:
    return {
        "id": str(pb.id),
        "generation": pb.generation,
        "parent_id": str(pb.parent_id) if pb.parent_id else None,
        "rules": list(pb.rules or []),
        "checklist": list(pb.checklist or []),
        "rationale": list(pb.rationale or []),
        "status": pb.status,
        "train_score": pb.train_score,
        "heldout_score": pb.heldout_score,
        "cycle_id": str(pb.cycle_id) if pb.cycle_id else None,
        "created_at": _iso(pb.created_at),
        "promoted_at": _iso(pb.promoted_at),
    }


def _new_baseline() -> LabPlaybook:
    return LabPlaybook(
        id=uuid.uuid4(), generation=0, parent_id=None, rules=list(lab_data.BASELINE_RULES),
        checklist=[], rationale=[], status="champion", promoted_at=datetime.now(timezone.utc),
    )


async def ensure_champion(session) -> LabPlaybook:
    champion = (
        await session.execute(select(LabPlaybook).where(LabPlaybook.status == "champion"))
    ).scalars().first()
    if champion is None:
        champion = _new_baseline()
        session.add(champion)
        await session.commit()
        await session.refresh(champion)
    return champion


async def active_cycle_id(session) -> uuid.UUID | None:
    if _LIVE:
        return next(iter(_LIVE))
    return (
        await session.execute(select(LabCycle.id).where(LabCycle.status == "running"))
    ).scalars().first()


async def cycles_today(session) -> int:
    midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return int(
        (await session.execute(
            select(func.count()).select_from(LabCycle).where(LabCycle.created_at >= midnight)
        )).scalar_one()
    )


async def get_state(session) -> dict:
    champion = await ensure_champion(session)
    playbooks = (
        await session.execute(
            select(LabPlaybook).where(LabPlaybook.status != "archived")
            .order_by(LabPlaybook.generation, LabPlaybook.created_at)
        )
    ).scalars().all()
    active = await active_cycle_id(session)
    models = _models()
    return {
        "task": lab_data.TASK,
        "rubric": lab_data.rubric(),
        "cases": {
            "train": [lab_data.public_case(c) for c in lab_data.cases_for("train")],
            "heldout": [lab_data.public_case(c) for c in lab_data.cases_for("heldout")],
        },
        "champion": playbook_dict(champion),
        "generations": [playbook_dict(p) for p in playbooks],
        "active_cycle_id": str(active) if active else None,
        "limits": {
            "max_calls": MAX_CALLS, "max_tokens": MAX_TOKENS, "max_seconds": MAX_SECONDS,
            "cycles_per_day": _cycles_per_day(), "cycles_today": await cycles_today(session),
        },
        "models": {k: model_label(v) for k, v in models.items()},
    }


# --- Human decisions ------------------------------------------------------------

async def _refuse_if_running(session) -> None:
    active = await active_cycle_id(session)
    if active:
        raise LabError(409, "A cycle is running; wait for it to finish first", {"cycle_id": str(active)})


async def promote(session, playbook_id: uuid.UUID) -> dict:
    await _refuse_if_running(session)
    candidate = await session.get(LabPlaybook, playbook_id)
    if candidate is None:
        raise LabError(404, "Playbook not found")
    if candidate.status != "candidate":
        raise LabError(409, "Only a candidate playbook can be promoted")
    champion = await ensure_champion(session)
    champion.status = "retired"
    candidate.status = "champion"
    candidate.promoted_at = datetime.now(timezone.utc)
    await session.commit()
    await session.refresh(candidate)
    return playbook_dict(candidate)


async def reject(session, playbook_id: uuid.UUID) -> None:
    candidate = await session.get(LabPlaybook, playbook_id)
    if candidate is None:
        raise LabError(404, "Playbook not found")
    if candidate.status != "candidate":
        raise LabError(409, "Only a candidate playbook can be rejected")
    candidate.status = "rejected"
    await session.commit()


async def rollback(session) -> dict:
    """Return to the playbook the current champion was derived from."""
    await _refuse_if_running(session)
    champion = await ensure_champion(session)
    previous = await session.get(LabPlaybook, champion.parent_id) if champion.parent_id else None
    if champion.generation == 0 or previous is None or previous.status == "archived":
        raise LabError(409, "Already on the original playbook (generation 0); nothing to roll back to")
    champion.status = "retired"
    previous.status = "champion"
    previous.promoted_at = datetime.now(timezone.utc)
    await session.commit()
    await session.refresh(previous)
    return playbook_dict(previous)


async def reset(session) -> dict:
    await _refuse_if_running(session)
    await session.execute(
        update(LabPlaybook).where(LabPlaybook.status != "archived").values(status="archived")
    )
    baseline = _new_baseline()
    session.add(baseline)
    await session.commit()
    await session.refresh(baseline)
    return playbook_dict(baseline)


# --- Starting a cycle -------------------------------------------------------------

async def start_cycle() -> uuid.UUID:
    async with _start_lock:
        async with SessionLocal() as session:
            active = await active_cycle_id(session)
            if active:
                raise LabError(409, "A cycle is already running", {"cycle_id": str(active)})
            cap = _cycles_per_day()
            if await cycles_today(session) >= cap:
                raise LabError(
                    429,
                    f"The lab has run its {cap} improvement cycles for today. Try again tomorrow, "
                    "or open the recorded cycle.",
                )
            champion = await ensure_champion(session)
            cycle_id = uuid.uuid4()
            row = LabCycle(
                id=cycle_id, status="running", phase="baseline", champion_id=champion.id,
                events=[], scores={}, case_results={}, budget={},
            )
            session.add(row)
            await session.commit()
            await session.refresh(row)
            cycle = Cycle(cycle_id, row.created_at)
            cycle.champion_id = champion.id
            _LIVE[cycle_id] = cycle
    task = asyncio.create_task(run_cycle(cycle))
    _TASKS.add(task)
    task.add_done_callback(_TASKS.discard)
    return cycle_id


async def get_cycle(session, cycle_id: uuid.UUID, after: int = 0) -> dict | None:
    live = _LIVE.get(cycle_id)
    if live is not None:
        return live.to_dict(after)
    row = await session.get(LabCycle, cycle_id)
    return _row_to_dict(row, after) if row is not None else None


async def mark_running_cycles_failed() -> int:
    """Startup hook: a cycle cannot survive a restart (it is an in-process task)."""
    async with SessionLocal() as session:
        rows = (
            await session.execute(select(LabCycle).where(LabCycle.status == "running"))
        ).scalars().all()
        for row in rows:
            row.status = "failed"
            row.phase = "finished"
            row.error = RESTART_MESSAGE
            row.verdict = "failed"
            row.verdict_reason = RESTART_MESSAGE
            row.finished_at = datetime.now(timezone.utc)
        await session.commit()
        return len(rows)


# --- JSON helpers -----------------------------------------------------------------

def parse_json_object(text: str) -> dict | None:
    """Pull the first JSON object out of a model reply (strips code fences)."""
    text = re.sub(r"```(?:json)?", "", text or "")
    decoder = json.JSONDecoder()
    for match in re.finditer(r"\{", text):
        try:
            obj, _ = decoder.raw_decode(text[match.start():])
        except ValueError:
            continue
        if isinstance(obj, dict):
            return obj
    return None


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower().replace("’", "'"))


def _ngrams(words: list[str], n: int = 6) -> set[tuple[str, ...]]:
    return {tuple(words[i:i + n]) for i in range(len(words) - n + 1)}


def _plural(n: int, one: str, many: str | None = None) -> str:
    return f"{n} {one if n == 1 else (many or one + 's')}"


# --- The team ---------------------------------------------------------------------

class _Ctx:
    def __init__(self, cycle: Cycle, phase: str, models: dict[str, str]):
        self.cycle = cycle
        self.phase = phase
        self.models = models


async def _ask(
    ctx: _Ctx, role: str, agent: str, model: str, system: str, user: str,
    max_tokens: int, temperature: float, case_id: str | None,
) -> str:
    """One LLM call with a budget check and one retry."""
    budget = ctx.cycle.budget
    last: Exception | None = None
    for attempt in (1, 2):
        budget.check()
        budget.calls += 1
        try:
            text, tokens = await llm_call(
                role, model, system, user, max_tokens, temperature,
                timeout=max(5.0, min(60.0, budget.remaining_seconds())),
            )
            budget.tokens += int(tokens or 0)
            if not (text or "").strip():
                raise LLMError("empty answer")
            return text
        except (BudgetStop, asyncio.CancelledError):
            raise
        except Exception as exc:  # noqa: BLE001 - any provider failure is retried once
            last = exc
            logger.warning("lab %s call failed (attempt %d): %s", role, attempt, exc)
            if attempt == 1:
                ctx.cycle.emit(
                    agent, "retry", f"{agent}'s AI call failed, trying once more.",
                    case_id=case_id, phase=ctx.phase,
                )
    raise LLMError(str(last))


def _playbook_text(rules: list[str]) -> str:
    return "\n".join(f"- {r}" for r in rules) if rules else "- (none yet)"


def score_case(passed: int, total: int, judge_score: int | None) -> float:
    base = passed / total if total else 0.0
    if judge_score is None:
        return round(100 * base, 1)
    return round(100 * (0.8 * base + 0.2 * judge_score / 5), 1)


def _check_results(case: dict, reply: str) -> list[dict]:
    return [
        {
            "id": cid,
            "label": lab_data.CHECKS[cid]["label"],
            "passed": bool(reply.strip()) and lab_data.evaluate_check(cid, reply, case["customer"]),
        }
        for cid in case["checks"]
    ]


def _finish_failed(ctx: _Ctx, case: dict, result: dict) -> dict:
    result["checks"] = _check_results(case, "")
    result["score"] = 0.0
    ctx.cycle.emit(
        "Lab", "error", f"No reply for {case['customer']}'s email: {result['error']}",
        case_id=case["id"], phase=ctx.phase,
    )
    return result


async def _process_case(ctx: _Ctx, case: dict, rules: list[str], checklist: list[str]) -> dict:
    cycle = ctx.cycle
    cid = case["id"]
    customer = case["customer"]
    email = f"Subject: {case['subject']}\n\n{case['message']}"
    team, judge_model = ctx.models["team"], ctx.models["judge"]
    result = {
        "case_id": cid, "split": case["split"], "reply": "", "checks": [], "judge": None,
        "score": 0.0, "words": 0, "error": None,
    }

    # 1. Triage
    try:
        raw = await _ask(
            ctx, "triage", "Triage", team,
            "You are the Triage agent of the Kestrel Charge support desk. Read the customer email. "
            'Answer with JSON only: {"intent": "<3-6 words>", "urgency": "low|normal|high", '
            '"missing_info": ["<things we must still ask the customer for>"]}',
            email, 120, 0.2, cid,
        )
    except LLMError:
        result["error"] = "Triage could not answer (the AI model was busy)."
        return _finish_failed(ctx, case, result)
    triage = parse_json_object(raw) or {}
    intent = str(triage.get("intent") or "general question").strip().lower()[:60]
    urgency = str(triage.get("urgency") or "normal").strip().lower()[:10]
    raw_missing = triage.get("missing_info")
    missing = [str(m)[:60] for m in (raw_missing if isinstance(raw_missing, list) else []) if m][:3]
    cycle.emit(
        "Triage", "output",
        f"Triage read {customer}'s email: {intent}, {urgency} urgency"
        + (f", missing {', '.join(missing)}." if missing else "."),
        case_id=cid, phase=ctx.phase,
        detail={"intent": intent, "urgency": urgency, "missing_info": missing},
    )

    # 2. Writer
    writer_system = (
        "You are the Writer on the Kestrel Charge support team. Write the email reply to the customer.\n"
        "Company facts (use a fact only when the customer's message needs it):\n"
        f"{lab_data.POLICY_TEXT}\n"
        "Team playbook rules (always follow them):\n"
        f"{_playbook_text(rules)}\n"
        "Write the reply text only, no subject line."
    )
    try:
        draft = (await _ask(
            ctx, "writer", "Writer", team, writer_system,
            f"Triage notes: {intent}; urgency {urgency}; missing: {', '.join(missing) or 'nothing'}\n\n"
            f"Customer first name: {customer}\n{email}",
            300, 0.4, cid,
        )).strip()
    except LLMError:
        result["error"] = "Writer could not answer (the AI model was busy)."
        return _finish_failed(ctx, case, result)
    draft_words = len(draft.split())
    cycle.emit("Writer", "output", f"Writer drafted a {draft_words}-word reply.",
               case_id=cid, phase=ctx.phase, detail={"words": draft_words})

    # 3. Reviewer
    reviewer_system = (
        "You are the Reviewer on the Kestrel Charge support team. Check the draft reply against the "
        "playbook checklist and rules. Fix anything missing, keep it short and friendly, and keep the "
        "customer's first name in the greeting. Answer with the final reply text only.\n"
        "Playbook checklist:\n"
        + (_playbook_text(checklist) if checklist else "- (no checklist yet: check tone and clarity)")
        + "\nPlaybook rules:\n" + _playbook_text(rules)
    )
    reply = draft
    try:
        reviewed = (await _ask(
            ctx, "reviewer", "Reviewer", team, reviewer_system,
            f"Customer first name: {customer}\n{email}\n\nDraft reply:\n{draft}", 300, 0.2, cid,
        )).strip()
        reply = reviewed or draft
        final_words = len(reply.split())
        if reply == draft:
            msg = "Reviewer approved the draft unchanged."
        else:
            msg = f"Reviewer revised the reply ({draft_words} to {final_words} words)."
        cycle.emit("Reviewer", "output", msg, case_id=cid, phase=ctx.phase, detail={"words": final_words})
    except LLMError:
        result["error"] = "Reviewer could not answer; the Writer's draft was used."
        cycle.emit("Reviewer", "error", "Reviewer could not answer, so the Writer's draft was kept.",
                   case_id=cid, phase=ctx.phase)

    # 4. Evaluator: fixed checks + judge
    checks = _check_results(case, reply)
    judge = None
    try:
        raw = await _ask(
            ctx, "judge", "Evaluator", judge_model,
            "You judge customer-support replies for tone, helpfulness and clarity. "
            'Answer with JSON only: {"score": <1-5>, "note": "<one sentence>"}',
            f"Customer email:\n{email}\n\nReply:\n{reply}", 80, 0.2, cid,
        )
        parsed = parse_json_object(raw) or {}
        score = int(round(float(parsed.get("score"))))
        judge = {"score": max(1, min(5, score)), "max": 5, "note": str(parsed.get("note") or "")[:200]}
    except (LLMError, TypeError, ValueError):
        if result["error"] is None:
            result["error"] = "The AI judge was unavailable; scored on the fixed checks only."

    passed = sum(1 for c in checks if c["passed"])
    result.update(
        reply=reply, checks=checks, judge=judge, words=len(reply.split()),
        score=score_case(passed, len(checks), judge["score"] if judge else None),
    )
    failed = [c["label"].lower() for c in checks if not c["passed"]]
    cycle.emit(
        "Evaluator", "score",
        f"Evaluator: {passed} of {len(checks)} checks passed"
        + (f", missing: {'; '.join(failed)}." if failed else ".")
        + f" Score {result['score']}.",
        case_id=cid, phase=ctx.phase,
        detail={"score": result["score"], "passed": passed, "total": len(checks)},
    )
    return result


async def _run_cases(
    cycle: Cycle, phase: str, side: str, cases: list[dict], rules: list[str], checklist: list[str],
    models: dict[str, str],
) -> dict[str, dict]:
    """Run the team on `cases` (3 at a time). Finished cases are stored on the cycle
    as they complete, so a budget stop keeps partial results."""
    ctx = _Ctx(cycle, phase, models)
    sem = asyncio.Semaphore(CONCURRENCY)
    store = cycle.case_results[side]

    async def one(case: dict) -> None:
        async with sem:
            store[case["id"]] = await _process_case(ctx, case, rules, checklist)

    outcomes = await asyncio.gather(*(one(c) for c in cases), return_exceptions=True)
    for outcome in outcomes:
        if isinstance(outcome, BaseException):
            raise outcome
    done = [store[c["id"]] for c in cases]
    broken = sum(1 for r in done if not r["reply"])
    if broken * 2 > len(cases):
        raise CycleFailed(BUSY_MESSAGE)
    return {r["case_id"]: r for r in done}


def split_score(results: dict[str, dict], split: str) -> float | None:
    scores = [r["score"] for r in results.values() if r["split"] == split]
    return round(sum(scores) / len(scores), 1) if scores else None


# --- The coach --------------------------------------------------------------------

COACH_SYSTEM = (
    "You are the Coach of a customer-support AI team at Kestrel Charge (a fictional EV-charging "
    "service). You improve the team's PLAYBOOK: short, general rules the Writer follows, and a "
    "checklist the Reviewer checks. You see the current playbook and the team's failures on "
    "training emails.\n"
    "Write GENERAL rules that would help on similar emails, for example: \"For charger faults, ask "
    "for the charger ID (KC-1234) and when it happened.\" Never write case-specific rules, never "
    "copy sentences from the emails, never mention a customer's name.\n"
    "Answer with JSON only, in this exact shape:\n"
    '{"rules": ["..."], "checklist": ["..."], '
    '"rationale": [{"change": "added|removed|edited", "text": "...", "why": "..."}]}\n'
    "Limits: at most 8 rules and 6 checklist items, each at most 140 characters. Keep rules that "
    "work, change or add what fixes the failures."
)


def _clip(text: str, limit: int = 140) -> str:
    text = " ".join(str(text).split())
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "."


def _string_list(value, max_items: int) -> list[str]:
    if not isinstance(value, list):
        return []
    out: list[str] = []
    for item in value:
        if isinstance(item, str) and item.strip():
            clipped = _clip(item)
            if clipped not in out:
                out.append(clipped)
    return out[:max_items]


def _failures_for_coach(champion: LabPlaybook, results: dict[str, dict]) -> str:
    """Only TRAINING cases ever go in here."""
    blocks = []
    for case in lab_data.cases_for("train"):
        res = results.get(case["id"])
        if not res:
            continue
        failed = [c["label"] for c in res["checks"] if not c["passed"]]
        if not failed:
            continue
        note = (res.get("judge") or {}).get("note") or "none"
        blocks.append(
            f"Email ({case['id']}): {case['subject']}\n{case['message']}\n"
            f"Team reply: {res['reply']}\n"
            f"Failed checks: {'; '.join(failed)}\nJudge note: {note}"
        )
    return (
        f"Current rules:\n{_playbook_text(list(champion.rules or []))}\n"
        f"Current checklist:\n{_playbook_text(list(champion.checklist or []))}\n\n"
        "Training failures:\n\n" + "\n\n".join(blocks)
    )


def _guard(items: list[str], corpus: set[tuple[str, ...]]) -> tuple[list[str], list[str]]:
    """Drop items that copy 6+ consecutive words from a training email."""
    kept, dropped = [], []
    for item in items:
        (dropped if _ngrams(_words(item)) & corpus else kept).append(item)
    return kept, dropped


async def _run_coach(cycle: Cycle, champion: LabPlaybook, results: dict[str, dict], models: dict) -> dict:
    ctx = _Ctx(cycle, "coach", models)
    prompt = _failures_for_coach(champion, results)
    parsed = None
    for attempt in (1, 2):
        try:
            raw = await _ask(ctx, "coach", "Coach", models["coach"], COACH_SYSTEM, prompt, 600, 0.3, None)
        except LLMError:
            raw = ""
        parsed = parse_json_object(raw)
        if parsed and isinstance(parsed.get("rules"), list):
            break
        parsed = None
        if attempt == 1:
            cycle.emit("Coach", "retry", "The Coach's answer could not be read, asking again.")
    if parsed is None:
        raise CycleFailed(BUSY_MESSAGE)

    rules = _string_list(parsed.get("rules"), 8)
    checklist = _string_list(parsed.get("checklist"), 6)

    corpus: set[tuple[str, ...]] = set()
    for case in lab_data.cases_for("train"):
        corpus |= _ngrams(_words(case["subject"]))
        corpus |= _ngrams(_words(case["message"]))
    rules, dropped_rules = _guard(rules, corpus)
    checklist, dropped_check = _guard(checklist, corpus)
    for text in dropped_rules + dropped_check:
        kind = "rule" if text in dropped_rules else "checklist item"
        cycle.emit(
            "Coach", "guard",
            f"Guard removed a {kind} that copied a training email word for word.",
            detail={"removed": text},
        )
    dropped = set(dropped_rules + dropped_check)

    rationale = []
    for entry in parsed.get("rationale") or []:
        if not isinstance(entry, dict):
            continue
        change = str(entry.get("change") or "").lower()
        text = _clip(entry.get("text") or "", 200)
        if change not in ("added", "removed", "edited") or not text or _clip(text) in dropped:
            continue
        rationale.append({"change": change, "text": text, "why": _clip(entry.get("why") or "", 240)})
    old = set(champion.rules or []) | set(champion.checklist or [])
    if not rationale:
        rationale = [
            {"change": "added", "text": t, "why": "Proposed by the Coach after the training failures."}
            for t in rules + checklist if t not in old
        ]

    new_rules = [t for t in rules if t not in old]
    new_checks = [t for t in checklist if t not in old]
    cycle.emit(
        "Coach", "proposal",
        f"Coach proposed {_plural(len(new_rules), 'new rule')} and "
        f"{_plural(len(new_checks), 'new checklist item')} "
        f"({len(rules)} rules and {len(checklist)} checklist items in total).",
        detail={"rules": len(rules), "checklist": len(checklist), "guard_removed": len(dropped)},
    )
    return {"rules": rules, "checklist": checklist, "rationale": rationale}


# --- The cycle ----------------------------------------------------------------------

def decide_verdict(champ_train, champ_held, cand_train, cand_held) -> tuple[str, str]:
    gain = round((cand_held or 0) - (champ_held or 0), 1)
    train_gain = round((cand_train or 0) - (champ_train or 0), 1)
    if gain >= 3.0:
        return "recommended", (
            f"Held-out score rose from {champ_held:.1f} to {cand_held:.1f} ({gain:+.1f}) "
            "on 4 emails the coach never saw."
        )
    if train_gain >= 10:
        return "overfit_warning", (
            f"Training score rose by {train_gain:+.1f} (to {cand_train:.1f}) but the held-out score moved only "
            f"{gain:+.1f} (from {champ_held:.1f} to {cand_held:.1f}). The new playbook may be memorising "
            "the training emails instead of learning general rules."
        )
    return "no_gain", (
        f"Held-out score went from {champ_held:.1f} to {cand_held:.1f} ({gain:+.1f}), which is below the "
        "+3.0 needed to recommend the new playbook."
    )


async def _save_champion_cache(champion_id: uuid.UUID, results: dict[str, dict]) -> tuple[float | None, float | None]:
    train, held = split_score(results, "train"), split_score(results, "heldout")
    async with SessionLocal() as session:
        row = await session.get(LabPlaybook, champion_id)
        row.train_score, row.heldout_score = train, held
        row.case_results = json.loads(json.dumps(results))
        await session.commit()
    return train, held


async def _run(cycle: Cycle) -> None:
    models = _models()
    async with SessionLocal() as session:
        champion = await ensure_champion(session)
        session.expunge(champion)
    cycle.champion_id = champion.id
    champ_rules, champ_check = list(champion.rules or []), list(champion.checklist or [])
    all_cases = lab_data.CASES

    # 1. Baseline (only when the champion has no cached results)
    if champion.case_results is None:
        await _set_phase(
            cycle, "baseline",
            "The current playbook is being measured on all 8 emails (4 training, 4 held-out) so we have "
            "a score to beat. Next the Coach will read the training failures.",
        )
        cycle.emit("Lab", "start", "Measuring the current playbook on all 8 emails.")
        results = await _run_cases(cycle, "baseline", "champion", all_cases, champ_rules, champ_check, models)
        train, held = await _save_champion_cache(champion.id, results)
    else:
        await _set_phase(
            cycle, "team",
            "The current playbook was already measured, so those saved results are reused. "
            "Next the Coach will read the training failures.",
        )
        results = dict(champion.case_results)
        cycle.case_results["champion"] = results
        train, held = champion.train_score, champion.heldout_score
        cycle.emit("Lab", "output", "Reusing the saved scores of the current playbook.")
    cycle.scores["champion_train"], cycle.scores["champion_heldout"] = train, held

    # 2. Evaluate summary
    n_failed = sum(
        1 for r in results.values() if r["split"] == "train" for c in r["checks"] if not c["passed"]
    )
    await _set_phase(
        cycle, "evaluate",
        f"The current playbook scores {train} on training emails and {held} on held-out emails. "
        "The Coach will now read only the training failures.",
    )
    cycle.emit(
        "Evaluator", "score",
        f"Current playbook: {train} on the training emails, {held} on the held-out emails. "
        f"{_plural(n_failed, 'training check')} failed.",
        detail={"train": train, "heldout": held},
    )
    if n_failed == 0:
        reason = "The current playbook already passes every training check, so there is nothing to improve."
        cycle.verdict, cycle.verdict_reason, cycle.summary = "no_gain", reason, reason
        cycle.status, cycle.phase = "done", "finished"
        cycle.emit("Lab", "decision", reason)
        return

    # 3. Coach (training failures only)
    await _set_phase(
        cycle, "coach",
        "The Coach, a stronger model, is reading the training failures and rewriting the playbook. "
        "It has never seen the held-out emails. Next, the new playbook is tested on all 8 emails.",
    )
    cycle.emit("Coach", "start", "Coach is reading the training failures.")
    proposal = await _run_coach(cycle, champion, results, models)

    # 4. Retest with the candidate on all 8 emails
    await _set_phase(
        cycle, "retest",
        "The candidate playbook is being tested on all 8 emails. The 4 held-out ones are the fair test: "
        "the Coach never saw them.",
    )
    cycle.emit("Lab", "start", "Testing the candidate playbook on all 8 emails.")
    cand_results = await _run_cases(
        cycle, "retest", "candidate", all_cases, proposal["rules"], proposal["checklist"], models
    )
    cand_train, cand_held = split_score(cand_results, "train"), split_score(cand_results, "heldout")
    cycle.scores["candidate_train"], cycle.scores["candidate_heldout"] = cand_train, cand_held

    # 5. Decide (a human promotes; nothing happens automatically)
    cycle.phase = "decide"
    verdict, reason = decide_verdict(train, held, cand_train, cand_held)
    async with SessionLocal() as session:
        top = (await session.execute(
            select(func.max(LabPlaybook.generation)).where(LabPlaybook.status != "archived")
        )).scalar_one()
        candidate = LabPlaybook(
            id=uuid.uuid4(), generation=(top or 0) + 1, parent_id=champion.id,
            rules=proposal["rules"], checklist=proposal["checklist"], rationale=proposal["rationale"],
            status="candidate", train_score=cand_train, heldout_score=cand_held,
            case_results=json.loads(json.dumps(cand_results)), cycle_id=cycle.id,
        )
        session.add(candidate)
        await session.commit()
        cycle.candidate_id = candidate.id
    cycle.verdict, cycle.verdict_reason = verdict, reason
    cycle.emit(
        "Evaluator", "score",
        f"Candidate scored {cand_held} on the held-out emails (champion: {held}) "
        f"and {cand_train} on the training emails (champion: {train}).",
        detail={"candidate_heldout": cand_held, "champion_heldout": held},
    )
    cycle.emit("Lab", "decision", reason, detail={"verdict": verdict})
    ending = {
        "recommended": "The lab recommends it, but nothing changes until you click Promote.",
        "overfit_warning": "The lab does not recommend it. You can still promote it or reject it.",
        "no_gain": "The lab sees no real gain. You can reject it or promote it anyway.",
    }[verdict]
    cycle.summary = f"{reason} {ending}"
    cycle.status, cycle.phase = "done", "finished"


async def run_cycle(cycle: Cycle) -> None:
    try:
        await _run(cycle)
    except BudgetStop as stop:
        cycle.status, cycle.phase = "stopped", "finished"
        msg = (
            f"The cycle stopped because it reached its {stop.reason}. "
            "Partial results are kept; no playbook was changed."
        )
        cycle.summary = msg
        cycle.emit("Lab", "budget", msg, detail={"reason": stop.reason})
    except CycleFailed as exc:
        _fail(cycle, str(exc))
    except asyncio.CancelledError:
        _fail(cycle, RESTART_MESSAGE)
        cycle.finished_at = datetime.now(timezone.utc)
        cycle.budget_snapshot = cycle.budget.as_dict()
        try:
            await asyncio.shield(persist(cycle))
        finally:
            _LIVE.pop(cycle.id, None)
        raise
    except Exception:  # noqa: BLE001 - never leave a cycle stuck in "running"
        logger.exception("lab cycle %s crashed", cycle.id)
        _fail(cycle, BUSY_MESSAGE)
    cycle.finished_at = datetime.now(timezone.utc)
    cycle.budget_snapshot = cycle.budget.as_dict()
    try:
        await persist(cycle)
    finally:
        _LIVE.pop(cycle.id, None)


def _fail(cycle: Cycle, message: str) -> None:
    cycle.status, cycle.phase = "failed", "finished"
    cycle.error = message
    cycle.verdict, cycle.verdict_reason, cycle.summary = "failed", message, message
    cycle.emit("Lab", "error", message)
