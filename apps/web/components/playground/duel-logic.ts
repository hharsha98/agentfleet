// Pure logic for the duel: lengths, creativity words, picking models, who finished
// first, the blind shuffle and the score kept in the browser. No React.

import { BUSY_TEXT, limitMessage } from "@/components/dash/format";

import { modelHome, modelName } from "@/lib/model-name";
import { plainError } from "@/lib/plain-error";

import { isFreeModel, type Usage } from "./compare";

// ---------- Settings in plain words ----------

export type LengthChoice = "short" | "medium" | "long" | "open";

export const LENGTHS: { value: LengthChoice; label: string; maxTokens: number | null; hint: string }[] = [
  { value: "short", label: "Short", maxTokens: 150, hint: "A few lines" },
  { value: "medium", label: "Medium", maxTokens: 500, hint: "A paragraph or two" },
  { value: "long", label: "Long", maxTokens: 1500, hint: "As much as it wants" },
  { value: "open", label: "No limit", maxTokens: null, hint: "The model decides" },
];

export function maxTokensFor(choice: LengthChoice): number | null {
  return LENGTHS.find((l) => l.value === choice)?.maxTokens ?? null;
}

/** The slider runs from 0 (careful) to 1.5 (creative), in tenths. */
export function creativityWord(value: number): string {
  if (value < 0.35) return "Careful";
  if (value < 0.95) return "Balanced";
  return "Creative";
}

// ---------- Models ----------

export type ModelFace = { id: string; name: string; provider: string; free: boolean };

export function modelFace(id: string): ModelFace {
  return { id, name: modelName(id), provider: modelHome(id) || "the built-in provider", free: isFreeModel(id) };
}

/**
 * Two different models at random. At least one of them is new compared with the
 * pair in `now`, as long as there are three to choose from. Tests fix `random`.
 */
export function pickTwo(
  models: string[],
  now: readonly string[] = [],
  random: () => number = Math.random,
): [string, string] | null {
  const unique = [...new Set(models)];
  if (unique.length < 2) return null;
  const draw = (from: string[]) => from[Math.floor(random() * from.length)];
  const fresh = unique.filter((m) => !now.includes(m));
  const first = draw(fresh.length > 0 ? fresh : unique);
  const second = draw(unique.filter((m) => m !== first));
  return random() < 0.5 ? [first, second] : [second, first];
}

/** A model for the other lane when both ended up the same (list order, first that differs). */
export function otherThan(models: string[], taken: string): string {
  return models.find((m) => m !== taken) ?? taken;
}

/** Blind test: which model sits in which lane is decided by a coin flip. */
export function blindOrder(random: () => number = Math.random): "keep" | "swap" {
  return random() < 0.5 ? "keep" : "swap";
}

// ---------- Lanes ----------

export type LaneStatus = "idle" | "running" | "done" | "error";

export type Lane = {
  status: LaneStatus;
  output: string;
  usage: Usage | null;
  error: string | null;
  /** Wall-clock start (ms), for the live clock. */
  startedAt: number | null;
  /** Wall-clock finish (ms), also for who was first. */
  endedAt: number | null;
};

export const IDLE_LANE: Lane = { status: "idle", output: "", usage: null, error: null, startedAt: null, endedAt: null };

/** Seconds the lane has been running (or ran), measured on this page. */
export function laneElapsedMs(lane: Lane, now: number): number {
  if (lane.startedAt === null) return 0;
  return Math.max(0, (lane.endedAt ?? now) - lane.startedAt);
}

export function clockText(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** "a" or "b" when exactly one lane answered first, else null (one failed, a tie, or not both done). */
export function finishedFirst(a: Lane, b: Lane): "a" | "b" | null {
  if (a.status !== "done" || b.status !== "done" || a.endedAt === null || b.endedAt === null) return null;
  // Compare how long each took: a side that was run again later did not start at the same time.
  const took = [laneElapsedMs(a, 0), laneElapsedMs(b, 0)];
  if (took[0] === took[1]) return null;
  return took[0] < took[1] ? "a" : "b";
}

export type DuelVerdict = { headline: string; note: string };

/** What stands between the two models: who is still at it, who was first, who failed. */
export function duelVerdict(a: Lane, b: Lane, nameA: string, nameB: string): DuelVerdict {
  if (a.status === "running" || b.status === "running") {
    if (a.status === "running" && b.status === "running") return { headline: "", note: "Both are thinking" };
    const [ready, waiting] = a.status === "running" ? [b, nameA] : [a, nameB];
    const other = a.status === "running" ? nameB : nameA;
    return { headline: "", note: ready.status === "done" ? `${other} is done. Waiting for ${waiting}.` : `Waiting for ${waiting}` };
  }
  if (a.status === "error" && b.status === "error") return { headline: "Neither could answer", note: "Try again in a moment." };
  if (a.status === "error") return { headline: `${nameA} could not answer`, note: "The other side is not affected." };
  if (b.status === "error") return { headline: `${nameB} could not answer`, note: "The other side is not affected." };
  const first = finishedFirst(a, b);
  if (!first) return { headline: "Both at the same time", note: "Read both and pick the better one." };
  const ahead = Math.abs(laneElapsedMs(a, 0) - laneElapsedMs(b, 0)) / 1000;
  return {
    headline: `${first === "a" ? nameA : nameB} was faster`,
    note: ahead < 0.05 ? "By a blink. Read both and pick the better one." : `By ${ahead.toFixed(1)} seconds. Now read both.`,
  };
}

/** True when a lane has something to compare. */
export function laneAnswered(l: Lane): l is Lane & { usage: Usage } {
  return l.status === "done" && l.usage !== null && l.output.length > 0;
}

/** A long answer is cut short on screen until the visitor asks for all of it. */
export function isLongAnswer(text: string): boolean {
  return text.length > 700 || text.split("\n").length > 12;
}

/** Plain words for a failed run call. The server already sends a plain sentence for model trouble. */
export function laneErrorText(status: number, detail: unknown, retryAfter?: string | null): string {
  const limit = limitMessage(status, detail, retryAfter);
  if (limit) return limit;
  if (status === 429) return BUSY_TEXT;
  if (typeof detail === "string" && detail.trim() && status < 500) return plainError(detail).slice(0, 240);
  if (typeof detail === "string" && detail.trim() && (status === 502 || status === 503)) return plainError(detail).slice(0, 240);
  if (status === 502 || status === 503) return "This model could not answer right now.";
  return "Something went wrong on our side.";
}

// ---------- Votes and the score kept in the browser ----------

export type Vote = "a" | "b" | "both" | "neither";

export type Score = {
  duels: number;
  /** By model id. */
  wins: Record<string, number>;
  played: Record<string, number>;
};

export const EMPTY_SCORE: Score = { duels: 0, wins: {}, played: {} };

export const SCORE_KEY = "af-duel-score";

function count(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function counts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
      if (typeof k === "string" && k.length <= 160) out[k] = count(n);
    }
  }
  return out;
}

/** Reads what localStorage kept. Anything odd gives an empty score. */
export function parseScore(raw: string | null): Score {
  if (!raw) return EMPTY_SCORE;
  try {
    const d = JSON.parse(raw) as Record<string, unknown>;
    return { duels: count(d.duels), wins: counts(d.wins), played: counts(d.played) };
  } catch {
    return EMPTY_SCORE;
  }
}

/** Adds one vote. Both models played; the winner (or both, for "both good") gets the win. */
export function addVote(score: Score, vote: Vote, modelA: string, modelB: string): Score {
  const wins = { ...score.wins };
  const played = { ...score.played };
  played[modelA] = (played[modelA] ?? 0) + 1;
  played[modelB] = (played[modelB] ?? 0) + 1;
  if (vote === "a" || vote === "both") wins[modelA] = (wins[modelA] ?? 0) + 1;
  if (vote === "b" || vote === "both") wins[modelB] = (wins[modelB] ?? 0) + 1;
  return { duels: score.duels + 1, wins, played };
}

/** "Rig large smart has won 3 of its 5 duels here." */
export function scoreSentence(score: Score, modelId: string): string | null {
  const played = score.played[modelId] ?? 0;
  if (played === 0) return null;
  const won = score.wins[modelId] ?? 0;
  return `${modelName(modelId)} has won ${won} of its ${played} ${played === 1 ? "duel" : "duels"} here.`;
}

export function voteSentence(vote: Vote): string {
  if (vote === "a") return "You picked the first answer.";
  if (vote === "b") return "You picked the second answer.";
  if (vote === "both") return "You said both were good.";
  return "You said neither was good.";
}

// ---------- Saving ----------

/** Title for a saved duel: the task, cut at a word boundary. */
export function duelTitle(task: string, typed: string): string {
  const t = (typed.trim() || task).replace(/\s+/g, " ").trim();
  if (!t) return "Untitled duel";
  if (t.length <= 60) return t;
  const cut = t.slice(0, 60);
  const space = cut.lastIndexOf(" ");
  return (space > 30 ? cut.slice(0, space) : cut).replace(/[,;:\s-]+$/, "");
}
