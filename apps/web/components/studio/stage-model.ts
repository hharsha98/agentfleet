// Turns a run into what the live stage and the story show. Pure functions.
// Everything comes from the run's real steps: a tool lights up only while its
// step is running, a source chip appears only when a result really holds it,
// and the story only tells steps that happened. Nothing is invented.

import type { IconName } from "@/components/landing/icons";
import type { StageLink, StageNode, StageState } from "@/components/room/stage";
import type { StoryItem } from "@/components/room/story";
import type { Skill } from "@/lib/studio-copy";

import type { Recording, RunState, Step } from "./run-state";
import { extractSources, formatDuration, hostOf, isNotConnected, toolKind, toPastTense } from "./tool-meta";

// -- The tools an agent can use ------------------------------------------------------------------

export type ToolInfo = {
  /** Stable id of the tile. Related raw tools (two YouTube tools) share one tile. */
  id: string;
  label: string;
  icon: IconName;
  caption: string;
  raw: string[];
};

const TOOL_TILES: Record<string, Omit<ToolInfo, "raw">> = {
  web_search: { id: "web", label: "Web search", icon: "search", caption: "Looks things up on the live web." },
  fetch_url: { id: "page", label: "Page reader", icon: "globe", caption: "Opens a web page and reads what is on it." },
  search_documents: {
    id: "docs",
    label: "Your documents",
    icon: "file-text",
    caption: "Looks through the files you added and quotes the right passages.",
  },
  sql_query: {
    id: "sql",
    label: "Sales database",
    icon: "database",
    caption: "Asks a demo sales database a question and gets real rows back.",
  },
  youtube_search: { id: "youtube", label: "YouTube", icon: "play", caption: "Finds real videos on YouTube and reads about them." },
  youtube_video: { id: "youtube", label: "YouTube", icon: "play", caption: "Finds real videos on YouTube and reads about them." },
  send_slack: { id: "slack", label: "Slack", icon: "send", caption: "Writes a short note for a Slack channel." },
  push_to_crm: { id: "crm", label: "CRM", icon: "briefcase", caption: "Files notes to a customer record." },
};

function humanize(raw: string): string {
  const words = raw.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The tiles for an agent's tool list, one tile per kind of thing. */
export function describeTools(rawTools: string[]): ToolInfo[] {
  const out: ToolInfo[] = [];
  for (const raw of rawTools) {
    const tile = TOOL_TILES[raw];
    const id = tile?.id ?? `tool-${raw}`;
    const existing = out.find((t) => t.id === id);
    if (existing) {
      existing.raw.push(raw);
      continue;
    }
    out.push(
      tile
        ? { ...tile, raw: [raw] }
        : { id, label: humanize(raw), icon: "plug", caption: "A tool this agent can use.", raw: [raw] },
    );
  }
  return out;
}

// -- Source chips -------------------------------------------------------------------------------

export type Chip = {
  key: string;
  label: string;
  icon: IconName;
  /** One plain sentence for the caption bar. */
  caption: string;
  url?: string;
};

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** What a finished tool step brought back, as small chips. */
export function stepChips(step: Step): Chip[] {
  if (step.kind !== "tool" || step.status !== "done") return [];
  const data = step.data;
  if (data?.kind === "links") {
    return data.items.map((i) => ({
      key: i.url,
      label: hostOf(i.url),
      icon: "globe",
      caption: clip(i.snippet ? `${i.title}. ${i.snippet}` : i.title, 150),
      url: i.url,
    }));
  }
  if (data?.kind === "videos") {
    return data.items.map((i) => ({
      key: i.url,
      label: i.channel || hostOf(i.url),
      icon: "play",
      caption: clip(i.channel ? `${i.title}, by ${i.channel}` : i.title, 150),
      url: i.url,
    }));
  }
  if (data?.kind === "passages") {
    const seen = new Set<string>();
    return data.items.flatMap((i) => {
      if (seen.has(i.document)) return [];
      seen.add(i.document);
      return [{ key: i.document, label: i.document, icon: "file-text" as const, caption: clip(i.text, 150) }];
    });
  }
  if (data?.kind === "table") {
    const n = data.row_count;
    return [
      {
        key: `rows-${step.id}`,
        label: `${n} ${n === 1 ? "row" : "rows"}`,
        icon: "database",
        caption: `Real rows with ${data.columns.slice(0, 4).join(", ")}.`,
      },
    ];
  }
  // No complete data (an older server): use what the cut preview and the call still show.
  const fromText = extractSources([step.preview ?? ""], "");
  if (fromText.length > 0) {
    return fromText.map((s) => ({
      key: s.url,
      label: s.domain,
      icon: s.youtube ? "play" : "globe",
      caption: clip(s.title ?? s.domain, 150),
      url: s.url,
    }));
  }
  const arg = step.args?.url;
  if (step.tool === "fetch_url" && typeof arg === "string" && /^https?:\/\//.test(arg)) {
    return [{ key: arg, label: hostOf(arg), icon: "globe", caption: `The page at ${hostOf(arg)}.`, url: arg }];
  }
  return [];
}

// -- The stage ------------------------------------------------------------------------------------

export type StageModel = { nodes: StageNode[]; links: StageLink[]; caption: string };

const AGENT_ID = "agent";


function toolState(tile: ToolInfo, steps: Step[]): StageState {
  const mine = steps.filter((s) => s.kind === "tool" && s.tool && tile.raw.includes(s.tool));
  if (mine.some((s) => s.status === "running")) return "active";
  if (mine.some((s) => s.status === "failed")) return "failed";
  if (mine.length > 0) return "done";
  return "idle";
}

/** The sentence under the stage, when nothing is pointed at. */
export function stageCaption(run: RunState, idleCaption: string): string {
  if (run.status === "idle") return idleCaption;
  if (run.status === "error") return "It stopped here. Your question is safe, try again below.";
  if (run.status === "stopped") return "You stopped this run.";
  if (run.status === "done") {
    return run.mode === "live" ? "Finished. Point at a source to see what it found." : "Finished. This is how it went.";
  }
  const open = [...run.steps].reverse().find((s) => s.status === "running");
  if (open) return open.kind === "write" ? "Writing the answer." : `${open.label}.`;
  return run.steps.length > 0 ? "Thinking about the next step." : "Thinking about your request.";
}

export function buildStage(args: {
  agent: { slug: string; name: string };
  tools: ToolInfo[];
  skills: Skill[];
  run: RunState;
  idleCaption: string;
  /** How many source chips to show next to each tool. */
  chipsPerTool?: number;
  maxChips?: number;
  /** A phone: the agent on top, its tools in a row below, and no chips on the stage. */
  compact?: boolean;
}): StageModel {
  const { agent, tools, skills, run, idleCaption } = args;
  const compact = args.compact ?? false;
  const perTool = compact ? 0 : (args.chipsPerTool ?? 3);
  const maxChips = args.maxChips ?? 7;
  const active = run.status === "running";
  const runningTool = run.steps.some((s) => s.kind === "tool" && s.status === "running");

  const agentState: StageState =
    run.status === "error"
      ? "idle"
      : run.status === "done"
        ? "done"
        : active && !runningTool
          ? "active"
          : "idle";

  const hasTools = tools.length > 0;
  const surround = hasTools ? tools.length : skills.length;
  // A small tree: the agent on top, what it can use in a row below, and what
  // each tool found underneath that tool. Orbits looked nicer but their
  // labels and source chips collided whenever the stage was not very wide.
  // With a single tool the two stand side by side instead.
  const pair = surround === 1;
  const agentX = pair ? 30 : 50;
  const agentY = pair ? 42 : compact ? 23 : 26;
  const places: { x: number; y: number }[] = pair
    ? [{ x: 70, y: 42 }]
    : Array.from({ length: surround }, (_, i) => ({
        x: compact ? 20 + (60 * i) / (surround - 1) : 15 + (70 * i) / (surround - 1),
        y: surround > 3 ? (i % 2 === 0 ? (compact ? 62 : 52) : compact ? 80 : 64) : compact ? 66 : 56,
      }));

  const nodes: StageNode[] = [
    {
      id: AGENT_ID,
      label: agent.name,
      agentSlug: agent.slug,
      x: agentX,
      y: agentY,
      size: "lg",
      state: agentState,
      caption: `${agent.name} reads your request, decides what it needs and writes the answer.`,
    },
  ];
  const links: StageLink[] = [];

  if (hasTools) {
    tools.forEach((tile, i) => {
      const state = toolState(tile, run.steps);
      nodes.push({
        id: `tool:${tile.id}`,
        label: tile.label,
        icon: tile.icon,
        x: places[i].x,
        y: places[i].y,
        size: "md",
        state,
        caption: tile.caption,
      });
      links.push({
        from: AGENT_ID,
        to: `tool:${tile.id}`,
        state: state === "active" ? "active" : state === "done" ? "done" : "idle",
        bend: i % 2 === 0 ? 6 : -6,
      });
    });

    // Chips: what each finished tool brought back, pushed outward from the agent.
    let chipCount = 0;
    tools.forEach((tile, ti) => {
      const origin = places[ti];
      const found: Chip[] = [];
      const seen = new Set<string>();
      for (const s of run.steps) {
        if (!s.tool || !tile.raw.includes(s.tool)) continue;
        for (const c of stepChips(s)) {
          if (!seen.has(c.key)) {
            seen.add(c.key);
            found.push(c);
          }
        }
      }
      const shown = found.slice(0, Math.min(perTool, Math.max(0, maxChips - chipCount)));
      shown.forEach((c, ci) => {
        const x = Math.min(90, Math.max(11, origin.x + (ci - (shown.length - 1) / 2) * 17));
        const y = Math.min(86, origin.y + 28);
        const id = `src:${tile.id}:${ci}`;
        nodes.push({
          id,
          label: c.label,
          icon: c.icon,
          hue: "green",
          x,
          y,
          size: "sm",
          state: "done",
          caption: c.caption,
        });
        links.push({ from: `tool:${tile.id}`, to: id, state: "done" });
        chipCount += 1;
      });
    });
  } else {
    skills.forEach((s, i) => {
      nodes.push({
        id: `skill:${i}`,
        label: s.label,
        icon: (["list-checks", "layers", "shield"] as const)[i % 3],
        x: places[i].x,
        y: places[i].y,
        size: "md",
        state: "idle",
        caption: s.caption,
      });
      links.push({ from: AGENT_ID, to: `skill:${i}`, state: run.status === "done" ? "done" : "idle", bend: i % 2 === 0 ? 6 : -6 });
    });
  }

  return { nodes, links, caption: stageCaption(run, idleCaption) };
}

/** The address behind a source chip node id, for opening it. */
export function chipUrlFor(run: RunState, tools: ToolInfo[], nodeId: string): string | null {
  const m = /^src:([^:]+):(\d+)$/.exec(nodeId);
  if (!m) return null;
  const tile = tools.find((t) => t.id === m[1]);
  if (!tile) return null;
  const found: Chip[] = [];
  const seen = new Set<string>();
  for (const s of run.steps) {
    if (!s.tool || !tile.raw.includes(s.tool)) continue;
    for (const c of stepChips(s)) {
      if (!seen.has(c.key)) {
        seen.add(c.key);
        found.push(c);
      }
    }
  }
  return found[Number(m[2])]?.url ?? null;
}

// -- The story --------------------------------------------------------------------------------------

/** The run told in plain sentences, one per real step. */
export function storyItems(run: RunState, agentSlug: string): StoryItem[] {
  return run.steps.map((s) => {
    const running = s.status === "running";
    const failed = s.status === "failed";
    const text =
      s.kind === "write"
        ? running
          ? "Writing the answer"
          : "Wrote the answer"
        : s.kind === "tool"
          ? running
            ? s.label
            : toPastTense(s.label)
          : s.label;
    const timed =
      s.kind === "tool" && s.endedAt !== undefined && s.endedAt > 0 && run.mode !== "history"
        ? formatDuration(s.endedAt - s.startedAt)
        : undefined;
    return {
      id: String(s.id),
      text,
      agentSlug,
      tone: failed ? "fail" : s.kind === "notice" || s.kind === "guard" ? "warn" : running ? "live" : "done",
      at: timed,
      detail: s.kind === "tool" && !running ? s.summary : undefined,
    };
  });
}

// -- The summary strip --------------------------------------------------------------------------------

/** "14.6 seconds", "1 minute 5 seconds". */
export function spokenDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} seconds`;
  const s = Math.round(ms / 1000);
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${m} ${m === 1 ? "minute" : "minutes"}${rest ? ` ${rest} seconds` : ""}`;
}

function times(n: number): string {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

/** "Searched the web twice, read 3 pages, answered in 14.6 seconds", plus what is not connected here. */
export function summaryLine(run: RunState): string {
  const count = (pred: (s: Step) => boolean) => run.steps.filter((s) => s.kind === "tool" && pred(s)).length;
  const parts: string[] = [];
  const missing: string[] = [];
  const web = count((s) => s.tool === "web_search");
  if (web) parts.push(`searched the web ${times(web)}`);
  const yt = count((s) => toolKind(s.tool ?? "") === "youtube");
  if (yt) parts.push(`looked on YouTube ${times(yt)}`);
  const pages = count((s) => s.tool === "fetch_url");
  if (pages) parts.push(`read ${pages} ${pages === 1 ? "page" : "pages"}`);
  const docs = count((s) => s.tool === "search_documents");
  if (docs) parts.push(`searched your documents ${times(docs)}`);
  const sql = count((s) => s.tool === "sql_query");
  if (sql) parts.push(`ran ${sql} ${sql === 1 ? "database query" : "database queries"}`);
  const slack = run.steps.filter((s) => s.kind === "tool" && s.tool === "send_slack");
  if (slack.some((s) => isNotConnected(s.preview ?? ""))) missing.push("Slack is not connected here.");
  else if (slack.length) parts.push("posted to Slack");
  const crm = run.steps.filter((s) => s.kind === "tool" && s.tool === "push_to_crm");
  if (crm.some((s) => isNotConnected(s.preview ?? ""))) missing.push("The CRM is not connected here.");
  else if (crm.length) parts.push("saved it to the CRM");
  const known = new Set(["web_search", "fetch_url", "search_documents", "sql_query", "send_slack", "push_to_crm"]);
  const other = count((s) => !known.has(s.tool ?? "") && toolKind(s.tool ?? "") !== "youtube");
  if (other) parts.push(`used ${other === 1 ? "another tool" : `${other} other tools`}`);

  const time = run.mode === "history" || run.finishedMs === null ? "" : spokenDuration(run.finishedMs);
  if (run.status === "stopped") parts.push(time ? `stopped after ${time}` : "stopped");
  else parts.push(time ? `answered in ${time}` : "answered");
  const text = parts.join(", ");
  const line = text.charAt(0).toUpperCase() + text.slice(1);
  return missing.length ? [`${line}.`, ...missing].join(" ") : line;
}

/** A short plain-text opening of a recorded answer: the first lines, without markdown marks. */
export function excerptOf(rec: Recording | null, max = 320): string | null {
  if (!rec) return null;
  let text = "";
  for (const e of rec.events) {
    const ev = e.event as { type?: string; content?: string } | null;
    if (ev?.type === "token" && typeof ev.content === "string") text += ev.content;
  }
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`>|]/g, "")
    .replace(/^\s*[-+]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length < 40) return null;
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
}
