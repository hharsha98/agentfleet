// Pure helpers that turn the lab's raw events into the plain-language story
// the Lab room tells: five loop steps, one sentence per "beat", a mark for each
// test email, and readable comparisons. No React and no fetch, so everything
// here is unit-tested in lab-story.test.ts.

import { alignDiff, diffLines } from "./lab-logic";
import type {
  CaseResult,
  CycleBody,
  LabCase,
  LabEvent,
  LabLimits,
  LabState,
  Playbook,
  Verdict,
} from "./types";

// ---------- the loop ----------

export type LoopStepId = "try" | "marked" | "learn" | "retry" | "decide";

export const LOOP_STEPS: { id: LoopStepId; label: string; caption: string }[] = [
  {
    id: "try",
    label: "Try",
    caption: "The team reads each customer email and writes a reply, following the current playbook.",
  },
  {
    id: "marked",
    label: "Get marked",
    caption: "A checker marks every reply out of 100 with fixed yes or no questions.",
  },
  {
    id: "learn",
    label: "Learn",
    caption: "A coach reads only the mistakes and writes a better playbook.",
  },
  {
    id: "retry",
    label: "Try again",
    caption: "The team answers the same emails again, now following the new playbook.",
  },
  {
    id: "decide",
    label: "Decide",
    caption: "The lab compares old and new on emails the coach never saw. A person decides.",
  },
];

export function stepIndex(id: LoopStepId): number {
  return LOOP_STEPS.findIndex((s) => s.id === id);
}

/** Which loop step one raw event belongs to. */
export function stepOfEvent(ev: Pick<LabEvent, "phase" | "kind">): LoopStepId {
  switch (ev.phase) {
    case "baseline":
      return ev.kind === "score" ? "marked" : "try";
    case "evaluate":
      return "marked";
    case "coach":
      return "learn";
    case "retest":
      return "retry";
    case "decide":
    case "finished":
      return "decide";
    default:
      return "try";
  }
}

// ---------- numbers in words ----------

const whole = (n: number) => String(Math.round(n));

/** "48 seconds", "1 minute 36 seconds". For people, not for tables. */
export function plainDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "an unknown time";
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total} second${total === 1 ? "" : "s"}`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  const minutes = `${m} minute${m === 1 ? "" : "s"}`;
  return s === 0 ? minutes : `${minutes} ${s} second${s === 1 ? "" : "s"}`;
}

export function cyclesLeft(limits: LabLimits | null | undefined): number | null {
  if (!limits || !Number.isFinite(limits.cycles_per_day)) return null;
  return Math.max(0, limits.cycles_per_day - (limits.cycles_today ?? 0));
}

/** What one real cycle costs, from the API's own limits. */
export function costLine(limits: LabLimits | null | undefined): string {
  if (!limits) return "Uses today's shared AI allowance.";
  const minutes = Math.max(1, Math.round(limits.max_seconds / 60));
  return `Uses up to ${limits.max_calls} of today's shared AI calls and stops by itself after ${minutes} minutes.`;
}

export function cyclesLeftLine(limits: LabLimits | null | undefined): string | null {
  const left = cyclesLeft(limits);
  if (left === null || !limits) return null;
  if (left === 0) return "No cycles are left today. They come back tomorrow.";
  return `${left} of ${limits.cycles_per_day} cycles left today.`;
}

// ---------- verdict ----------

export function verdictLine(verdict: string | null | undefined): string {
  switch (verdict) {
    case "recommended":
      return "The new version is clearly better on fresh emails. The lab recommends it.";
    case "overfit_warning":
      return "Better on the practice emails, but not on fresh ones. The lab does not recommend it.";
    case "no_gain":
      return "No real gain this time. The lab does not recommend it.";
    case "failed":
      return "The cycle did not finish. Nothing was changed.";
    default:
      return "The lab has not reached a verdict yet.";
  }
}

export function verdictHeadline(verdict: Verdict | string | null | undefined): string {
  switch (verdict) {
    case "recommended":
      return "Better";
    case "overfit_warning":
      return "Better only on practice";
    case "no_gain":
      return "No real gain";
    case "failed":
      return "Did not finish";
    default:
      return "Not decided yet";
  }
}

/** The rule the lab applies, in one sentence. */
export const VERDICT_RULE =
  "A new version only counts as better when it gains at least 3 points on emails the coach never saw.";

// ---------- beats: one plain sentence per meaningful event ----------

export type BeatTone = "info" | "done" | "warn" | "fail";

export type Beat = {
  key: string;
  step: LoopStepId;
  text: string;
  tone: BeatTone;
  /** Index of the last raw event this beat covers. */
  upTo: number;
  elapsedMs: number;
  caseId: string | null;
};

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function firstName(c: LabCase | undefined, fallback: string): string {
  const n = c?.customer?.trim();
  return n ? n : fallback;
}

/**
 * Boil the raw events down: the team's drafts are many and small, so each
 * round of drafting becomes one beat. Scores, the coach and the verdict get a
 * beat each. Events with a lower index are always shown with their beat.
 */
export function buildBeats(events: LabEvent[], cases: LabCase[]): Beat[] {
  const byId = new Map(cases.map((c) => [c.id, c]));
  const sorted = [...events].sort((a, b) => a.i - b.i);
  const beats: Beat[] = [];
  const draftingSeen = new Set<string>();
  const before = new Map<string, number>();

  const push = (ev: LabEvent, text: string, tone: BeatTone = "info") => {
    beats.push({
      key: `b${ev.i}`,
      step: stepOfEvent(ev),
      text,
      tone,
      upTo: ev.i,
      elapsedMs: ev.elapsed_ms,
      caseId: ev.case_id ?? null,
    });
  };

  for (const ev of sorted) {
    const detail = ev.detail ?? {};
    if (ev.kind === "output") {
      if (draftingSeen.has(ev.phase)) {
        const last = beats[beats.length - 1];
        if (last) last.upTo = ev.i;
        continue;
      }
      draftingSeen.add(ev.phase);
      push(
        ev,
        ev.phase === "retest"
          ? "The team answers the same emails again, following the new playbook."
          : "The team reads each email and writes a reply, following the current playbook.",
      );
      continue;
    }
    if (ev.kind === "score" && ev.case_id) {
      const name = firstName(byId.get(ev.case_id), ev.case_id);
      const score = num(detail.score);
      const passed = num(detail.passed);
      const total = num(detail.total);
      const checks = passed !== null && total !== null ? ` (${passed} of ${total} checks passed)` : "";
      if (score === null) {
        push(ev, ev.message);
        continue;
      }
      if (ev.phase === "retest") {
        const old = before.get(ev.case_id);
        const was = old !== undefined ? `, it was ${whole(old)}` : "";
        push(ev, `${name}'s email now gets ${whole(score)} out of 100${was}${checks}.`, old !== undefined && score > old ? "done" : "info");
      } else {
        before.set(ev.case_id, score);
        push(ev, `${name}'s email gets ${whole(score)} out of 100${checks}.`);
      }
      continue;
    }
    if (ev.kind === "score" && ev.phase === "evaluate") {
      const t = num(detail.train);
      const h = num(detail.heldout);
      push(
        ev,
        t !== null && h !== null
          ? `The current playbook scores ${whole(t)} on the practice emails and ${whole(h)} on the fresh ones.`
          : ev.message,
      );
      continue;
    }
    if (ev.kind === "score" && ev.phase === "decide") {
      const c = num(detail.champion_heldout);
      const n = num(detail.candidate_heldout);
      push(
        ev,
        c !== null && n !== null
          ? `On fresh emails the new playbook scores ${whole(n)}. The old one scores ${whole(c)}.`
          : ev.message,
      );
      continue;
    }
    if (ev.kind === "start") {
      if (ev.phase === "coach") push(ev, "The coach reads only the mistakes on the practice emails.");
      else if (ev.phase === "retest") push(ev, "Now the new playbook is tested on all the emails.");
      else push(ev, "The lab starts. First it measures how the current playbook does.");
      continue;
    }
    if (ev.kind === "proposal") {
      const rules = num(detail.rules);
      const list = num(detail.checklist);
      const removed = num(detail.guard_removed) ?? 0;
      const base =
        rules !== null && list !== null
          ? `The coach writes a new playbook with ${rules} rule${rules === 1 ? "" : "s"} and ${list} checklist item${list === 1 ? "" : "s"}.`
          : "The coach writes a new playbook.";
      push(ev, removed > 0 ? `${base} A guard removed ${removed} that copied a practice email.` : base, "done");
      continue;
    }
    if (ev.kind === "decision") {
      const v = typeof detail.verdict === "string" ? detail.verdict : null;
      push(ev, v ? verdictLine(v) : ev.message, v === "recommended" ? "done" : v === "failed" ? "fail" : "warn");
      continue;
    }
    if (ev.kind === "retry") {
      push(ev, "The AI was busy, so the lab is trying that step again.", "warn");
      continue;
    }
    if (ev.kind === "guard") {
      push(ev, "A safety guard removed a rule that copied a practice email.", "warn");
      continue;
    }
    if (ev.kind === "budget") {
      push(ev, "The lab reached its safety limit and stopped.", "warn");
      continue;
    }
    if (ev.kind === "error") {
      push(ev, `Something went wrong: ${ev.message}`, "fail");
      continue;
    }
    push(ev, ev.message);
  }
  return beats;
}

/** How many raw events are visible when `shown` beats are revealed. */
export function eventsUpToBeat(beats: Beat[], shown: number): number {
  if (shown <= 0) return -1;
  return beats[Math.min(shown, beats.length) - 1]?.upTo ?? -1;
}

/** The loop step to light up after `shown` beats (the first step when none). */
export function currentStep(beats: Beat[], shown: number): LoopStepId {
  if (shown <= 0 || beats.length === 0) return "try";
  return beats[Math.min(shown, beats.length) - 1].step;
}

/** Wall-clock gap between beats in a replay: about 25 seconds in all at 1x. */
export const REPLAY_TOTAL_MS = 25_000;
export const REPLAY_SPEEDS = [0.5, 1, 2] as const;
export type ReplaySpeed = (typeof REPLAY_SPEEDS)[number];

export function beatDelayMs(beatCount: number, speed: number): number {
  const s = speed > 0 ? speed : 1;
  return Math.max(250, REPLAY_TOTAL_MS / Math.max(1, beatCount) / s);
}

// ---------- marks per email ----------

export type Outcome = "better" | "same" | "worse" | "pending";

export type EmailMark = {
  caseId: string;
  split: "train" | "heldout";
  before: number | null;
  after: number | null;
};

export function outcomeOf(m: Pick<EmailMark, "before" | "after">): Outcome {
  if (m.before === null || m.after === null) return "pending";
  const d = m.after - m.before;
  if (d > 0.05) return "better";
  if (d < -0.05) return "worse";
  return "same";
}

export function countOutcomes(marks: EmailMark[]): { better: number; same: number; worse: number; measured: number } {
  const out = { better: 0, same: 0, worse: 0, measured: 0 };
  for (const m of marks) {
    const o = outcomeOf(m);
    if (o === "pending") continue;
    out.measured += 1;
    out[o] += 1;
  }
  return out;
}

/**
 * The mark of every test email before (current playbook) and after (new
 * playbook). Finished cycles bring their full results; a running or replayed
 * cycle is read from its score events, so the marks appear as they happen.
 */
export function emailMarks(cycle: CycleBody | null, cases: LabState["cases"]): EmailMark[] {
  const all: { c: LabCase; split: "train" | "heldout" }[] = [
    ...cases.train.map((c) => ({ c, split: "train" as const })),
    ...cases.heldout.map((c) => ({ c, split: "heldout" as const })),
  ];
  const fromEvents = new Map<string, { before: number | null; after: number | null }>();
  for (const ev of cycle?.events ?? []) {
    if (ev.kind !== "score" || !ev.case_id) continue;
    const score = num(ev.detail?.score);
    if (score === null) continue;
    const slot = fromEvents.get(ev.case_id) ?? { before: null, after: null };
    if (ev.phase === "retest") slot.after = score;
    else if (ev.phase === "baseline") slot.before = score;
    fromEvents.set(ev.case_id, slot);
  }
  const results = cycle?.case_results ?? null;
  return all.map(({ c, split }) => {
    const ev = fromEvents.get(c.id);
    const old = results?.champion?.[c.id]?.score ?? null;
    const neu = results?.candidate?.[c.id]?.score ?? null;
    return { caseId: c.id, split, before: old ?? ev?.before ?? null, after: neu ?? ev?.after ?? null };
  });
}

export function shortSubject(text: string, max = 28): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > 10 ? cut.slice(0, at) : cut).trimEnd()}...`;
}

/** Titles never carry a whole prompt: the first 60 characters, cut at a word. */
export function shortTitle(text: string, max = 60): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > 20 ? cut.slice(0, at) : cut).trimEnd()}...`;
}

// ---------- comparing two replies, word by word ----------

export type Seg = { text: string; changed: boolean };

function merge(words: { text: string; changed: boolean }[]): Seg[] {
  const out: Seg[] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (last && last.changed === w.changed) last.text += ` ${w.text}`;
    else out.push({ text: w.text, changed: w.changed });
  }
  return out;
}

/** The old and the new reply as runs of words, the words that differ marked. */
export function compareReplies(oldReply: string, newReply: string): { before: Seg[]; after: Seg[] } {
  const a = oldReply.split(/\s+/).filter(Boolean);
  const b = newReply.split(/\s+/).filter(Boolean);
  // Very long replies would make the table large; fall back to "all changed".
  if (a.length * b.length > 250_000) {
    return { before: merge(a.map((text) => ({ text, changed: true }))), after: merge(b.map((text) => ({ text, changed: true }))) };
  }
  const diff = diffLines(a, b);
  const before: { text: string; changed: boolean }[] = [];
  const after: { text: string; changed: boolean }[] = [];
  for (const d of diff) {
    if (d.kind === "same") {
      before.push({ text: d.text, changed: false });
      after.push({ text: d.text, changed: false });
    } else if (d.kind === "removed") before.push({ text: d.text, changed: true });
    else after.push({ text: d.text, changed: true });
  }
  return { before: merge(before), after: merge(after) };
}

export type CheckRow = { id: string; label: string; before: boolean | null; after: boolean | null };

/** Each rubric question with the answer for the old and for the new reply. */
export function checkRows(
  rubric: LabState["rubric"],
  before: CaseResult | undefined,
  after: CaseResult | undefined,
): CheckRow[] {
  const pick = (r: CaseResult | undefined, id: string): boolean | null => {
    const c = r?.checks.find((x) => x.id === id);
    return c ? c.passed : null;
  };
  const ids = new Map<string, string>();
  for (const r of rubric) ids.set(r.id, r.label);
  for (const r of [before, after]) for (const c of r?.checks ?? []) if (!ids.has(c.id)) ids.set(c.id, c.label);
  const rows: CheckRow[] = [];
  for (const [id, label] of ids) {
    const b = pick(before, id);
    const a = pick(after, id);
    if (b === null && a === null) continue;
    rows.push({ id, label, before: b, after: a });
  }
  return rows;
}

// ---------- the playbook, in words ----------

export type ChangeKind = "added" | "removed" | "changed" | "kept";

export type PlaybookRow = {
  kind: ChangeKind;
  text: string;
  oldText?: string;
  why: string | null;
};

export type PlaybookSection = { id: "rules" | "checklist"; title: string; rows: PlaybookRow[] };

function rowsFor(before: string[], after: string[], pb: Playbook | null): PlaybookRow[] {
  const aligned = alignDiff(diffLines(before, after), pb?.rationale);
  const rows: PlaybookRow[] = [];
  for (const r of aligned) {
    if (r.left?.kind === "same" && r.right?.kind === "same") {
      rows.push({ kind: "kept", text: r.right.text, why: null });
    } else if (r.left && r.right) {
      rows.push({ kind: "changed", text: r.right.text, oldText: r.left.text, why: r.why });
    } else if (r.right) {
      rows.push({ kind: "added", text: r.right.text, why: r.why });
    } else if (r.left) {
      rows.push({ kind: "removed", text: r.left.text, why: r.why });
    }
  }
  return rows;
}

/** A readable comparison of two playbooks (the parent is optional). */
export function playbookSections(before: Playbook | null, after: Playbook | null): PlaybookSection[] {
  if (!after) return [];
  return [
    { id: "rules", title: "Rules the team follows", rows: rowsFor(before?.rules ?? [], after.rules, after) },
    { id: "checklist", title: "Checklist the reviewer uses", rows: rowsFor(before?.checklist ?? [], after.checklist, after) },
  ];
}

export function changeCount(sections: PlaybookSection[]): number {
  return sections.reduce((n, s) => n + s.rows.filter((r) => r.kind !== "kept").length, 0);
}

// ---------- over time ----------

export function statusWord(status: string): string {
  switch (status) {
    case "champion":
      return "In use";
    case "candidate":
      return "Waiting for a decision";
    case "rejected":
      return "Not used";
    case "retired":
      return "Replaced";
    default:
      return status;
  }
}
