// Pure helpers that turn the recorded cycle (GET /api/v1/lab/recorded) into the
// same shapes the live page uses, so a replay runs through the same
// components. A replay never touches the real lab: it only reshapes data.

import { eventsUpToBeat, type Beat } from "./lab-story";
import type { CycleBody, LabCase, LabState, Playbook, RationaleItem, RecordedBody } from "./types";

const EMPTY_SCORES = {
  champion_train: null,
  champion_heldout: null,
  candidate_train: null,
  candidate_heldout: null,
};

/** Every test email of a lab state, practice emails first. */
export function allCases(state: LabState | null | undefined): LabCase[] {
  return state ? [...state.cases.train, ...state.cases.heldout] : [];
}

/**
 * The cycle as it looked after `shown` beats of the story. Until the last beat
 * only the events and the phase are shown; scores, verdict and case results
 * appear at the very end (the recording stores only the final numbers, and we
 * do not invent in-between ones).
 */
export function recordedCycleAt(rec: RecordedBody, beats: Beat[], shown: number): CycleBody {
  const full = rec.cycle;
  if (shown >= beats.length) return { ...full, recorded: true };
  const upTo = eventsUpToBeat(beats, shown);
  const events = full.events.filter((ev) => ev.i <= upTo);
  const last = events[events.length - 1];
  return {
    ...full,
    status: "running",
    phase: last?.phase ?? "baseline",
    elapsed_ms: last?.elapsed_ms ?? 0,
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

/** The lab state to show in the replay (before the end: as recorded before the run). */
export function recordedStateAt(rec: RecordedBody, done: boolean): LabState {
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
