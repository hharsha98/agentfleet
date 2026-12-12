// Pure helpers that turn a recorded cycle (GET /api/v1/lab/recorded) into the
// same shapes the live page uses, so a replay runs through the same
// components. A replay never touches the real lab: it only reshapes data.

import { revealedEvents } from "./lab-logic";
import type { CycleBody, LabState, Playbook, RationaleItem, RecordedBody } from "./types";

const EMPTY_SCORES = {
  champion_train: null,
  champion_heldout: null,
  candidate_train: null,
  candidate_heldout: null,
};

/** Where a replay ends, in recorded milliseconds. */
export function recordedEndMs(rec: RecordedBody): number {
  const last = rec.cycle.events.reduce((m, ev) => Math.max(m, ev.elapsed_ms), 0);
  return Math.max(last, rec.real_duration_ms || 0);
}

/**
 * The cycle as it looked `pos` recorded-milliseconds into the run. Until the
 * end only the events and the phase are shown; scores, verdict and case
 * results appear when the replay finishes (the recording only stores the
 * final numbers, and we do not invent in-between ones).
 */
export function replayCycleAt(rec: RecordedBody, pos: number, done: boolean): CycleBody {
  const full = rec.cycle;
  if (done) return { ...full, recorded: true };
  const events = revealedEvents(full.events, pos, 1);
  const last = events[events.length - 1];
  return {
    ...full,
    status: "running",
    phase: last?.phase ?? "baseline",
    elapsed_ms: pos,
    events,
    candidate_id: null,
    scores: EMPTY_SCORES,
    verdict: null,
    verdict_reason: null,
    case_results: null,
    budget: full.budget ?? null,
    summary: null,
    error: null,
    finished_at: null,
    recorded: true,
  };
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === "string");
}

/**
 * A candidate playbook for the diff. Prefer the recording's own `state_after`;
 * otherwise look for a playbook inside the proposal event's detail. Returns
 * null when the recording does not carry the text (the UI then says so).
 */
export function candidateFromRecording(rec: RecordedBody): Playbook | null {
  const id = rec.cycle.candidate_id;
  if (!id) return null;
  const fromAfter = rec.state_after?.generations.find((g) => g.id === id);
  if (fromAfter) return fromAfter;

  for (const ev of rec.cycle.events) {
    if (ev.kind !== "proposal" || !ev.detail) continue;
    const raw = (ev.detail.playbook ?? ev.detail.candidate ?? ev.detail) as Record<string, unknown>;
    if (!raw || !isStringArray(raw.rules)) continue;
    const champion = rec.state_before.champion;
    return {
      id,
      generation:
        typeof raw.generation === "number" ? raw.generation : (champion?.generation ?? 0) + 1,
      parent_id: champion?.id ?? null,
      rules: raw.rules,
      checklist: isStringArray(raw.checklist) ? raw.checklist : [],
      rationale: Array.isArray(raw.rationale) ? (raw.rationale as RationaleItem[]) : [],
      status: "candidate",
      train_score: rec.cycle.scores.candidate_train,
      heldout_score: rec.cycle.scores.candidate_heldout,
      cycle_id: rec.cycle.id,
    };
  }
  return null;
}

/** The lab state to show during a replay (before the end: as recorded before the run). */
export function replayStateAt(rec: RecordedBody, done: boolean): LabState {
  if (!done) return { ...rec.state_before, active_cycle_id: null };
  if (rec.state_after) return { ...rec.state_after, active_cycle_id: null };
  const candidate = candidateFromRecording(rec);
  const before = rec.state_before;
  const alreadyThere = candidate ? before.generations.some((g) => g.id === candidate.id) : true;
  return {
    ...before,
    active_cycle_id: null,
    generations: candidate && !alreadyThere ? [...before.generations, candidate] : before.generations,
  };
}
