// Pure helpers that turn the real recordings in public/recorded/ into the
// rows the landing page shows. No React, no DOM, so node:test can run them.
// Rule: every value returned here is read from the recording or computed from
// its timestamps. Nothing is invented.

import { describeCall, toPastTense } from "@/components/studio/tool-meta";

// ---------- shared formatting ----------

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** "2026-12-09T21:13:03Z" -> "9 Dec 2026" (UTC, so server and browser agree). */
export function formatCapturedDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** 15900 -> "15.9 seconds"; 90000 -> "1 minute 30 seconds". */
export function formatSeconds(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
  const s = ms / 1000;
  if (s < 59.95) {
    const text = s.toFixed(1);
    return `${text} ${Number(text) === 1 ? "second" : "seconds"}`;
  }
  const total = Math.round(s);
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  const m = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return rest === 0 ? m : `${m} ${rest} ${rest === 1 ? "second" : "seconds"}`;
}

function formatInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function clip(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

// ---------- single agent run (studio recording) ----------

export type StudioEventPayload = {
  type: string;
  name?: string;
  arguments?: Record<string, unknown>;
  content?: string;
  model_label?: string;
  usage?: { tokens_in?: number; tokens_out?: number; cost_usd?: number };
};

export type StudioRecording = {
  agent_slug: string;
  prompt: string;
  captured_at: string;
  real_duration_ms: number;
  model_label?: string;
  events: { t_ms: number; event: StudioEventPayload }[];
};

export type TraceRow =
  | { kind: "tool"; label: string; durationLabel: string | null }
  | { kind: "answer"; lines: string[] };

export type StudioTrace = {
  dateLabel: string | null;
  tookLabel: string | null;
  modelLabel: string | null;
  prompt: string;
  rows: TraceRow[];
  tokensLabel: string | null;
  costLabel: string | null;
};

/** What the step did, in the app's own plain words: "Searched the web for “x”". */
function toolLabel(name: string, args: Record<string, unknown> | undefined): string {
  return toPastTense(describeCall(name, args ?? {}));
}

/** Take the first few non-empty lines of the answer, with list markers removed. */
export function answerStart(text: string, maxLines = 3, maxChars = 150): string[] {
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:[*\-•]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l.length > 0)
    .slice(0, maxLines)
    .map((l) => clip(l, maxChars));
}

export function buildStudioTrace(rec: StudioRecording): StudioTrace {
  const rows: TraceRow[] = [];
  const used = new Set<number>();
  let answer = "";
  let done: StudioEventPayload | undefined;

  rec.events.forEach((e, i) => {
    const ev = e.event;
    if (ev.type === "tool_call" && ev.name) {
      // Pair each call with the next unused result of the same tool.
      const j = rec.events.findIndex(
        (x, k) =>
          k > i && !used.has(k) && x.event.type === "tool_result" && x.event.name === ev.name,
      );
      let durationLabel: string | null = null;
      if (j >= 0) {
        used.add(j);
        durationLabel = formatSeconds(rec.events[j].t_ms - e.t_ms);
      }
      rows.push({ kind: "tool", label: toolLabel(ev.name, ev.arguments), durationLabel });
    } else if (ev.type === "token" && typeof ev.content === "string") {
      answer += ev.content;
    } else if (ev.type === "done") {
      done = ev;
    }
  });

  const lines = answerStart(answer);
  if (lines.length > 0) rows.push({ kind: "answer", lines });

  const usage = done?.usage;
  const hasTokens =
    typeof usage?.tokens_in === "number" && typeof usage?.tokens_out === "number";
  return {
    dateLabel: formatCapturedDate(rec.captured_at),
    tookLabel: formatSeconds(rec.real_duration_ms),
    modelLabel: done?.model_label ?? rec.model_label ?? null,
    prompt: rec.prompt,
    rows,
    tokensLabel: hasTokens
      ? `${formatInt(usage!.tokens_in!)} tokens in, ${formatInt(usage!.tokens_out!)} out`
      : null,
    costLabel: typeof usage?.cost_usd === "number" ? `$${usage.cost_usd.toFixed(2)}` : null,
  };
}

// ---------- mission (mission recording) ----------

export type MissionTaskLike = {
  ordinal: number;
  title: string;
  agent_slug: string;
  agent_name?: string | null;
  status: string;
  latency_ms?: number | null;
  started_at?: string | null;
  finished_at?: string | null;
};

export type MissionRecording = {
  goal: string;
  captured_at: string;
  real_duration_ms: number;
  frames: { t_ms: number; run: { status: string; tasks?: MissionTaskLike[] | null } }[];
};

export type MissionStepRow = {
  title: string;
  agentName: string;
  agentSlug: string;
  /** Real time the step ran, or null when the recording has no timing for it. */
  durationLabel: string | null;
  done: boolean;
};

export type MissionSummary = {
  goal: string;
  dateLabel: string | null;
  totalLabel: string | null;
  statusLabel: string;
  statusOk: boolean;
  steps: MissionStepRow[];
};

function stepMs(t: MissionTaskLike): number | null {
  if (typeof t.latency_ms === "number" && t.latency_ms >= 0) return t.latency_ms;
  const a = t.started_at ? Date.parse(t.started_at) : NaN;
  const b = t.finished_at ? Date.parse(t.finished_at) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? b - a : null;
}

const STATUS_LABELS: Record<string, string> = {
  done: "Done",
  failed: "Failed",
  running: "Running",
  planning: "Planning",
  awaiting_approval: "Waiting for approval",
};

export function buildMissionSummary(rec: MissionRecording): MissionSummary {
  const last = rec.frames[rec.frames.length - 1]?.run;
  const tasks = [...(last?.tasks ?? [])].sort((a, b) => a.ordinal - b.ordinal);
  const status = last?.status ?? "unknown";
  return {
    goal: rec.goal,
    dateLabel: formatCapturedDate(rec.captured_at),
    totalLabel: formatSeconds(rec.real_duration_ms),
    statusLabel: STATUS_LABELS[status] ?? status,
    statusOk: status === "done",
    steps: tasks.map((t) => ({
      title: t.title,
      agentName: t.agent_name ?? t.agent_slug,
      agentSlug: t.agent_slug,
      durationLabel: formatSeconds(stepMs(t)),
      done: t.status === "done",
    })),
  };
}
