// The thinking behind the Home page, with no React in it: which rooms work
// together (the fleet map), what the question field suggests, how recent
// missions and chats are merged into "pick up where you left off", and the
// small numbers of the "Right now" strip. Tested in plain node.

import { findAgents, type FinderAgent } from "@/lib/agent-finder";
import { askedText } from "@/lib/asked-text";
import type { RoomId } from "@/lib/rooms";
import type { TrailItem, TrailKind } from "@/lib/trail";

// -- The fleet map -------------------------------------------------------------------------------

export type MapRoomId = Exclude<RoomId, "home" | "changelog">;

/** The thirteen rooms on the map, by group, in the order they stand on their ring. */
export const MAP_GROUPS: readonly { id: "work" | "build" | "trust"; label: string; rooms: readonly MapRoomId[] }[] = [
  { id: "work", label: "Put agents to work", rooms: ["chat", "missions", "workflows", "automations", "voice"] },
  { id: "build", label: "Build your fleet", rooms: ["agents", "templates", "documents", "playground"] },
  { id: "trust", label: "Check and trust", rooms: ["lab", "evals", "guardrails", "usage"] },
];

export const MAP_ROOM_IDS: readonly MapRoomId[] = MAP_GROUPS.flatMap((g) => g.rooms);

/** What each room is for, one plain sentence for the caption under the map. */
export const MAP_CAPTIONS: Record<MapRoomId, string> = {
  chat: "Chat: ask one agent a question and watch every step it takes.",
  missions: "Missions: give the whole team one goal and watch it get done.",
  workflows: "Workflows: chain agents together and run the chain in one click.",
  automations: "Automations: let agents work on a schedule, without you.",
  voice: "Voice: talk to an agent and hear it answer.",
  agents: "Agents: meet the team and give one a job.",
  templates: "Templates: add a ready-made agent to your fleet in one click.",
  documents: "Documents: give your agents files to read and quote from.",
  playground: "Playground: put two AI models head to head on the same task.",
  lab: "Lab: watch an agent try, get marked and improve itself.",
  evals: "Evals: give your agents an exam and see what passes.",
  guardrails: "Guardrails: try to trick an agent and see what the guard catches.",
  usage: "Usage: see what your agents use, and what is left for today.",
};

/** Rooms that work with each other. Pairs are listed once; `relatedRooms` reads both ways. */
const PAIRS: readonly (readonly [MapRoomId, MapRoomId])[] = [
  ["documents", "agents"],
  ["documents", "chat"],
  ["templates", "agents"],
  ["agents", "missions"],
  ["agents", "workflows"],
  ["automations", "missions"],
  ["lab", "agents"],
  ["evals", "agents"],
  ["guardrails", "agents"],
  ["guardrails", "chat"],
  ["guardrails", "missions"],
  ["chat", "agents"],
  ["voice", "agents"],
  ["playground", "agents"],
];

/** The rooms that light up while a room is pointed at. Usage works with every room. */
export function relatedRooms(id: MapRoomId): MapRoomId[] {
  if (id === "usage") return MAP_ROOM_IDS.filter((r) => r !== "usage");
  const out = new Set<MapRoomId>();
  for (const [a, b] of PAIRS) {
    if (a === id) out.add(b);
    if (b === id) out.add(a);
  }
  // Usage watches every room, so it is always related.
  out.add("usage");
  out.delete(id);
  return MAP_ROOM_IDS.filter((r) => out.has(r));
}

/** The few connections drawn faintly while nothing is pointed at, so the map reads as a map. */
export const RESTING_LINKS: readonly (readonly [MapRoomId, MapRoomId])[] = [
  ["agents", "missions"],
  ["agents", "chat"],
  ["agents", "lab"],
  ["templates", "agents"],
];

export function isMapRoom(value: string): value is MapRoomId {
  return (MAP_ROOM_IDS as readonly string[]).includes(value);
}

// -- The question field ---------------------------------------------------------------------------

export type AskSuggestion =
  | { kind: "agent"; slug: string; name: string; reason: string; href: string }
  | { kind: "mission"; href: string }
  | { kind: "build"; href: string };

export const MAX_ASK_CHARS = 600;

export function askHref(slug: string, text: string): string {
  return `/agents/${encodeURIComponent(slug)}?prompt=${encodeURIComponent(text)}`;
}

export function missionHref(text: string): string {
  return `/missions?goal=${encodeURIComponent(text)}`;
}

/**
 * What to offer for a sentence: the best three agents, then "make it a mission".
 * When nobody fits, the offer is the mission and "build an agent for this".
 */
export function suggestionsFor(text: string, agents: FinderAgent[]): AskSuggestion[] {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_ASK_CHARS);
  if (clean.length < 2) return [];
  const byName = new Map(agents.map((a) => [a.slug, a]));
  const picks: AskSuggestion[] = [];
  for (const m of findAgents(clean, agents).slice(0, 3)) {
    const agent = byName.get(m.slug);
    if (!agent) continue;
    picks.push({ kind: "agent", slug: m.slug, name: agent.name, reason: m.reason, href: askHref(m.slug, clean) });
  }
  picks.push({ kind: "mission", href: missionHref(clean) });
  if (picks.length === 1) picks.push({ kind: "build", href: `/agents?new=1` });
  return picks;
}

/** The rotating sentences in the empty question field. */
export const ASK_PLACEHOLDERS: readonly string[] = [
  "Check if a claim is true...",
  "Compare two products for me...",
  "Make a chart from my sales data...",
  "Write a launch post for my app...",
  "Find good videos about a topic...",
  "Design a system for 10,000 users...",
];

// -- Pick up where you left off --------------------------------------------------------------------

export type RecentRun = { id: string; goal: string; status: string; created_at: string; sample?: boolean };
export type RecentChat = {
  id: string;
  title?: string;
  preview?: string;
  created_at: string;
  answered?: boolean;
  sample?: boolean;
};

export type PickUpItem = {
  key: string;
  kind: TrailKind;
  title: string;
  state: string;
  tone: "waiting" | "working" | "done" | "failed" | "quiet";
  href: string;
  at: number;
};

export function shortText(text: string, max = 60): string {
  const clean = askedText(text).replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const at = cut.lastIndexOf(" ");
  const base = at > max * 0.5 ? cut.slice(0, at) : cut;
  return `${base.replace(/[\s,;:.\-]+$/, "")}...`;
}

export function missionState(status: string): { state: string; tone: PickUpItem["tone"] } {
  switch (status) {
    case "awaiting_approval":
      return { state: "Waiting for your OK", tone: "waiting" };
    case "running":
    case "pending":
    case "planning":
      return { state: "Working now", tone: "working" };
    case "done":
      return { state: "Finished", tone: "done" };
    case "done_with_issues":
      return { state: "Finished, with a few issues", tone: "waiting" };
    case "failed":
      return { state: "Did not finish", tone: "failed" };
    default:
      return { state: "Started", tone: "quiet" };
  }
}

function stamp(iso: string): number {
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(iso);
  const ms = Date.parse(hasZone || !iso.includes("T") ? iso : `${iso}Z`);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * What THIS visitor did, newest first (from the trail in their own browser).
 * A mission of theirs that waits for an OK goes to the front.
 */
export function ownItems(trail: TrailItem[], runs: RecentRun[], max = 3): PickUpItem[] {
  // Documents all open the same library, so the newest one stands for the rest.
  const newestDocument = trail.find((t) => t.kind === "document");
  const items = trail.filter((t) => t.kind !== "document" || t === newestDocument).map((t): PickUpItem => {
    const run = t.kind === "mission" ? runs.find((r) => r.id === t.id) : undefined;
    const { state, tone } = run ? missionState(run.status) : { state: OWN_STATE[t.kind], tone: "quiet" as const };
    return { key: `${t.kind}-${t.id}`, kind: t.kind, title: shortText(t.title, 120) || OWN_STATE[t.kind], state, tone, href: t.href, at: t.at };
  });
  return waitingFirst(items).slice(0, max);
}

const OWN_STATE: Record<TrailKind, string> = {
  mission: "Your mission",
  chat: "Your question",
  agent: "Your agent",
  workflow: "Your workflow",
  document: "In your library",
};

/** One mission that waits for an OK moves to the front; the rest stay newest first. */
function waitingFirst(items: PickUpItem[]): PickUpItem[] {
  const newest = [...items].sort((a, b) => b.at - a.at);
  const at = newest.findIndex((i) => i.kind === "mission" && i.tone === "waiting" && i.state === "Waiting for your OK");
  return at > 0 ? [newest[at], ...newest.filter((_, i) => i !== at)] : newest;
}

/**
 * The newest real missions and chats of the whole workspace, for a visitor who
 * has not started anything yet. Invented demo rows are left out.
 */
export function workspaceItems(runs: RecentRun[], chats: RecentChat[], max = 3): PickUpItem[] {
  const items: PickUpItem[] = [];
  for (const r of runs) {
    if (r.sample) continue;
    const { state, tone } = missionState(r.status);
    items.push({
      key: `m-${r.id}`,
      kind: "mission",
      title: shortText(r.goal) || "A mission",
      state,
      tone,
      href: `/missions?run=${encodeURIComponent(r.id)}`,
      at: stamp(r.created_at),
    });
  }
  for (const c of chats) {
    if (c.sample) continue;
    const title = shortText(c.preview || c.title || "");
    if (!title) continue;
    items.push({
      key: `c-${c.id}`,
      kind: "chat",
      title,
      state: c.answered ? "Answered" : "Not answered yet",
      tone: c.answered ? "quiet" : "waiting",
      href: `/chat?conversation=${encodeURIComponent(c.id)}`,
      at: stamp(c.created_at),
    });
  }
  return waitingFirst(items).slice(0, max);
}

// -- Rooms you have explored ------------------------------------------------------------------------------

/** The order in which a new visitor gets most out of the rooms, with one line to look forward to. */
const NEXT_STOPS: readonly (readonly [MapRoomId, string])[] = [
  ["missions", "Watch a team of agents share one job."],
  ["agents", "Meet the team and give one of them a job."],
  ["lab", "Watch an agent get marked and improve itself."],
  ["guardrails", "Try to trick an agent. The guard is awake."],
  ["documents", "Add a file and ask it something."],
  ["playground", "Let two AI models fight it out on one task."],
  ["chat", "Ask a question and watch every step."],
  ["workflows", "Chain agents together like building blocks."],
  ["evals", "Give an agent an exam and see its marks."],
  ["automations", "Let an agent work while you sleep."],
  ["templates", "Add a ready-made agent in one click."],
  ["voice", "Talk to an agent and hear it answer."],
  ["usage", "See what all of this costs."],
];

export type Explored = {
  seen: MapRoomId[];
  total: number;
  headline: string;
  /** The next room worth a visit, or null when every room has been seen. */
  next: { id: MapRoomId; teaser: string } | null;
};

export function exploredRooms(visited: readonly RoomId[]): Explored {
  const seen = MAP_ROOM_IDS.filter((id) => visited.includes(id));
  const total = MAP_ROOM_IDS.length;
  const next = NEXT_STOPS.find(([id]) => !seen.includes(id));
  return {
    seen,
    total,
    headline:
      seen.length === 0
        ? `${total} rooms to explore`
        : seen.length === total
          ? `You have explored all ${total} rooms`
          : `You have explored ${seen.length} of ${total} rooms`,
    next: next ? { id: next[0], teaser: next[1] } : null,
  };
}

/** "3 minutes ago", "yesterday", "12 Dec". */
export function timeAgo(at: number, now: number): string {
  if (!at) return "";
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return m === 1 ? "1 minute ago" : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// -- Right now ----------------------------------------------------------------------------------------

export type RightNowItem = { key: string; text: string; href: string; tone: "waiting" | "quiet" };

export function countWaiting(runs: { status: string; sample?: boolean }[]): number {
  return runs.filter((r) => r.status === "awaiting_approval" && !r.sample).length;
}

/** Percent of the shared daily allowance used, or null when there is no limit to compare with. */
export function allowancePercent(tokensToday: number, limit: number | null | undefined): number | null {
  if (!limit || limit <= 0 || !Number.isFinite(tokensToday)) return null;
  return Math.min(100, Math.round((tokensToday / limit) * 100));
}

export function rightNowItems(args: {
  agentCount: number;
  waiting: number | null;
  percent: number | null;
}): RightNowItem[] {
  const out: RightNowItem[] = [];
  if (args.agentCount > 0) {
    out.push({
      key: "agents",
      text: `${args.agentCount} ${args.agentCount === 1 ? "agent" : "agents"} ready`,
      href: "/agents",
      tone: "quiet",
    });
  }
  if (args.waiting !== null) {
    out.push(
      args.waiting > 0
        ? {
            key: "waiting",
            text: `${args.waiting} ${args.waiting === 1 ? "mission waits" : "missions wait"} for your OK`,
            href: "/missions",
            tone: "waiting",
          }
        : { key: "waiting", text: "No mission is waiting for you", href: "/missions", tone: "quiet" },
    );
  }
  if (args.percent !== null) {
    out.push({
      key: "usage",
      text: `Today ${args.percent}% of the shared allowance used`,
      href: "/usage",
      tone: "quiet",
    });
  }
  return out;
}
