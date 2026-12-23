// Pure logic that links a source (a URL shown as a card) to the step that
// found it. Only real data is used: a source matches a step when its URL
// literally appears in that step's tool arguments or tool result preview. A
// source that matches nothing simply never highlights anything.

import type { ToolData } from "@/lib/tool-data";

export type MatchableStep = {
  id: number;
  preview?: string;
  args?: Record<string, unknown>;
  /** The complete result: its links count too, the preview is cut short. */
  data?: ToolData;
};

export type SourceMatch = {
  /** source key -> ids of the steps that mention it */
  stepsBySource: Record<string, number[]>;
  /** step id -> keys of the sources it mentions */
  sourcesByStep: Record<number, string[]>;
};

export type Hover = { kind: "step"; id: number } | { kind: "source"; key: string } | null;

const URL_RE = /https?:\/\/[^\s<>"'`)\]\\]+/g;

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?]+$/, "");
}

/**
 * A stable key for a URL so that tiny differences do not matter: protocol,
 * "www.", a trailing slash and a #fragment are ignored, and every YouTube link
 * form for one video (watch?v=, youtu.be/, /shorts/, /embed/) shares one key.
 */
export function urlKey(url: string): string {
  const raw = cleanUrl(url.trim());
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      if (id) return `yt:${id}`;
    }
    if (host === "youtube.com" || host.endsWith(".youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return `yt:${v}`;
      const m = /^\/(?:shorts|embed|live)\/([\w-]{6,})/.exec(u.pathname);
      if (m) return `yt:${m[1]}`;
    }
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${path}${u.search}`.toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
  }
}

function argsText(args: Record<string, unknown> | undefined): string {
  if (!args) return "";
  try {
    return JSON.stringify(args);
  } catch {
    return "";
  }
}

function dataUrls(data: ToolData | undefined): string {
  if (!data || (data.kind !== "links" && data.kind !== "videos")) return "";
  return data.items.map((i) => i.url).join("\n");
}

/** Every URL key found anywhere in a piece of text. */
export function urlKeysIn(text: string): Set<string> {
  const keys = new Set<string>();
  for (const m of text.matchAll(URL_RE)) keys.add(urlKey(m[0]));
  return keys;
}

export function matchSourcesToSteps(steps: MatchableStep[], sourceUrls: string[]): SourceMatch {
  const stepsBySource: Record<string, number[]> = {};
  const sourcesByStep: Record<number, string[]> = {};
  const wanted = new Set(sourceUrls.map(urlKey));
  for (const step of steps) {
    const found = urlKeysIn(`${step.preview ?? ""}\n${argsText(step.args)}\n${dataUrls(step.data)}`);
    for (const key of found) {
      if (!wanted.has(key)) continue;
      (stepsBySource[key] ??= []).push(step.id);
      (sourcesByStep[step.id] ??= []).push(key);
    }
  }
  return { stepsBySource, sourcesByStep };
}

/** Which steps and which sources light up for the current hover or focus. */
export function highlightFor(
  match: SourceMatch,
  hover: Hover,
): { stepIds: Set<number>; sourceKeys: Set<string> } {
  const stepIds = new Set<number>();
  const sourceKeys = new Set<string>();
  if (!hover) return { stepIds, sourceKeys };
  if (hover.kind === "step") {
    stepIds.add(hover.id);
    for (const k of match.sourcesByStep[hover.id] ?? []) sourceKeys.add(k);
  } else {
    sourceKeys.add(hover.key);
    for (const id of match.stepsBySource[hover.key] ?? []) stepIds.add(id);
  }
  return { stepIds, sourceKeys };
}
