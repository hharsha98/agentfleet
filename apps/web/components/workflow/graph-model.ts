// The workflow as plain data, plus every change you can make to it, as pure
// functions. The builder keeps ONE graph in this shape (the same shape the API
// stores, so saving is a straight copy) and never edits it in place: each
// function here returns a new graph, or the very same object when nothing
// changed, which is how the undo history knows to skip a no-op.
import { builderWaveRanks } from "./layout";

// Mirrors the server's caps. The server stays the real authority; these only
// grey out buttons before a doomed request.
export const MAX_NODES = 40;
export const MAX_EDGES = 120;

// How big a step looks on the canvas, and the grid new steps snap into.
export const STEP_W = 272;
export const STEP_H = 156;
export const COL = 352;
export const ROW = 192;

export type Point = { x: number; y: number };

export type StepNode = {
  id: string;
  agent_slug: string;
  title: string;
  instruction: string;
  needs_approval: boolean;
  position: Point;
};

export type StepEdge = { id: string; source: string; target: string };

export type WorkflowGraph = { schema_version: 1; nodes: StepNode[]; edges: StepEdge[] };

export const EMPTY_GRAPH: WorkflowGraph = { schema_version: 1, nodes: [], edges: [] };

// The server only accepts ids matching ^[A-Za-z0-9_-]{1,64}$. Base 36 digits
// are always inside that set.
export function genId(prefix: string, rand: () => number = Math.random, now: () => number = Date.now): string {
  return `${prefix}${now().toString(36)}${rand().toString(36).slice(2, 8)}`;
}

export function hasNode(g: WorkflowGraph, id: string): boolean {
  return g.nodes.some((n) => n.id === id);
}

export function nodeById(g: WorkflowGraph, id: string | null | undefined): StepNode | null {
  return id ? (g.nodes.find((n) => n.id === id) ?? null) : null;
}

/** The first non-empty line of an instruction, for the small preview on a step. */
export function firstLine(text: string): string {
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (t) return t;
  }
  return "";
}

// --- links ------------------------------------------------------------------

export function canConnect(g: WorkflowGraph, source: string, target: string): boolean {
  if (!source || !target || source === target) return false;
  if (!hasNode(g, source) || !hasNode(g, target)) return false;
  if (g.edges.some((e) => e.source === source && e.target === target)) return false;
  return g.edges.length < MAX_EDGES;
}

export function connect(g: WorkflowGraph, source: string, target: string, id: string = genId("e")): WorkflowGraph {
  if (!canConnect(g, source, target)) return g;
  return { ...g, edges: [...g.edges, { id, source, target }] };
}

export function disconnect(g: WorkflowGraph, edgeIds: string[]): WorkflowGraph {
  if (edgeIds.length === 0) return g;
  const gone = new Set(edgeIds);
  if (!g.edges.some((e) => gone.has(e.id))) return g;
  return { ...g, edges: g.edges.filter((e) => !gone.has(e.id)) };
}

/** Steps whose result this step uses (links pointing into it). */
export function inputsOf(g: WorkflowGraph, id: string): string[] {
  return g.edges.filter((e) => e.target === id).map((e) => e.source);
}

/** Steps that use this step's result. */
export function outputsOf(g: WorkflowGraph, id: string): string[] {
  return g.edges.filter((e) => e.source === id).map((e) => e.target);
}

/** Every step that comes after this one, directly or through others. */
export function descendantsOf(g: WorkflowGraph, id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length > 0) {
    const cur = stack.pop() as string;
    for (const e of g.edges) {
      if (e.source === cur && !out.has(e.target)) {
        out.add(e.target);
        stack.push(e.target);
      }
    }
  }
  return out;
}

/** True when linking source to target would make the steps wait on each other in a loop. */
export function wouldLoop(g: WorkflowGraph, source: string, target: string): boolean {
  if (source === target) return true;
  return descendantsOf(g, target).has(source);
}

/** Turn "target uses the result of source" on or off. */
export function setInput(g: WorkflowGraph, target: string, source: string, on: boolean): WorkflowGraph {
  if (on) return connect(g, source, target);
  return disconnect(
    g,
    g.edges.filter((e) => e.source === source && e.target === target).map((e) => e.id),
  );
}

// --- steps ------------------------------------------------------------------

function overlaps(g: WorkflowGraph, p: Point): boolean {
  return g.nodes.some(
    (n) => Math.abs(n.position.x - p.x) < STEP_W * 0.9 && Math.abs(n.position.y - p.y) < STEP_H * 0.9,
  );
}

/**
 * Where a new step goes. After a step: one column to the right, and further
 * down while that spot is taken (so a second step after the same one stands
 * beside the first). With nothing selected: the first free spot in the left
 * column. With a drop point: exactly there (the point is the left middle).
 */
export function placeStep(g: WorkflowGraph, afterId: string | null, at?: Point): Point {
  if (at) return { x: Math.round(at.x), y: Math.round(at.y - STEP_H / 2) };
  const after = nodeById(g, afterId);
  let p: Point = after ? { x: after.position.x + COL, y: after.position.y } : { x: 0, y: 0 };
  let guard = 0;
  while (overlaps(g, p) && guard++ < MAX_NODES + 2) p = { x: p.x, y: p.y + ROW };
  return p;
}

export type NewStep = { agent_slug: string; title: string; instruction?: string; needs_approval?: boolean };

export function canAddStep(g: WorkflowGraph): boolean {
  return g.nodes.length < MAX_NODES;
}

/**
 * Adds a step. When `afterId` names an existing step the new one is linked to
 * it, so a chain builds itself one click at a time.
 */
export function addStep(
  g: WorkflowGraph,
  step: NewStep,
  opts: { afterId?: string | null; at?: Point; id?: string; edgeId?: string } = {},
): { graph: WorkflowGraph; id: string | null } {
  if (!canAddStep(g)) return { graph: g, id: null };
  const id = opts.id ?? genId("n");
  const afterId = opts.afterId && hasNode(g, opts.afterId) ? opts.afterId : null;
  const node: StepNode = {
    id,
    agent_slug: step.agent_slug,
    title: step.title,
    instruction: step.instruction ?? "",
    needs_approval: step.needs_approval ?? false,
    position: placeStep(g, afterId, opts.at),
  };
  const withNode: WorkflowGraph = { ...g, nodes: [...g.nodes, node] };
  const graph = afterId ? connect(withNode, afterId, id, opts.edgeId) : withNode;
  return { graph, id };
}

export function removeSteps(g: WorkflowGraph, ids: string[]): WorkflowGraph {
  const gone = new Set(ids.filter((id) => hasNode(g, id)));
  if (gone.size === 0) return g;
  return {
    ...g,
    nodes: g.nodes.filter((n) => !gone.has(n.id)),
    edges: g.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
  };
}

export type StepPatch = Partial<Pick<StepNode, "agent_slug" | "title" | "instruction" | "needs_approval">>;

export function patchStep(g: WorkflowGraph, id: string, patch: StepPatch): WorkflowGraph {
  const node = nodeById(g, id);
  if (!node) return g;
  const changed = (Object.keys(patch) as (keyof StepPatch)[]).some((k) => patch[k] !== undefined && patch[k] !== node[k]);
  if (!changed) return g;
  return { ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) };
}

/** Moves steps to new places (a drag). Unknown ids are ignored. */
export function moveSteps(g: WorkflowGraph, positions: Record<string, Point>): WorkflowGraph {
  let changed = false;
  const nodes = g.nodes.map((n) => {
    const p = positions[n.id];
    if (!p || (p.x === n.position.x && p.y === n.position.y)) return n;
    changed = true;
    return { ...n, position: { x: Math.round(p.x), y: Math.round(p.y) } };
  });
  return changed ? { ...g, nodes } : g;
}

/**
 * Swaps WHAT two steps do (agent, name, instruction, approval) and leaves
 * their places and links alone. On a phone this is "move up" and "move down":
 * the step runs earlier or later while the shape of the chain stays put.
 */
export function swapStepContent(g: WorkflowGraph, a: string, b: string): WorkflowGraph {
  const na = nodeById(g, a);
  const nb = nodeById(g, b);
  if (!na || !nb || a === b) return g;
  const pick = (n: StepNode) => ({
    agent_slug: n.agent_slug,
    title: n.title,
    instruction: n.instruction,
    needs_approval: n.needs_approval,
  });
  return {
    ...g,
    nodes: g.nodes.map((n) => (n.id === a ? { ...n, ...pick(nb) } : n.id === b ? { ...n, ...pick(na) } : n)),
  };
}

// --- order ------------------------------------------------------------------

export type StepOrder = {
  /** Steps in the order they run (parallel steps by their place, top to bottom). */
  steps: StepNode[];
  /** Steps that can run at the same time, one list per round. Empty when there is a loop. */
  rounds: StepNode[][];
  /** The number printed on each step: 1 for the first one to run, and so on. */
  numberById: Record<string, number>;
  /** Zero-based round per step. Empty when there is a loop. */
  roundById: Record<string, number>;
  hasLoop: boolean;
};

export function orderSteps(g: WorkflowGraph): StepOrder {
  const ids = g.nodes.map((n) => n.id);
  const { rankById, hasCycle } = builderWaveRanks(ids, g.edges);
  const index = new Map(g.nodes.map((n, i) => [n.id, i]));
  const byPlace = (a: StepNode, b: StepNode) =>
    a.position.y - b.position.y || a.position.x - b.position.x || (index.get(a.id) ?? 0) - (index.get(b.id) ?? 0);

  let steps: StepNode[];
  let rounds: StepNode[][] = [];
  if (hasCycle) {
    steps = [...g.nodes].sort((a, b) => a.position.x - b.position.x || byPlace(a, b));
  } else {
    const grouped = new Map<number, StepNode[]>();
    for (const n of g.nodes) {
      const r = rankById[n.id] ?? 0;
      const list = grouped.get(r);
      if (list) list.push(n);
      else grouped.set(r, [n]);
    }
    rounds = [...grouped.keys()].sort((a, b) => a - b).map((r) => (grouped.get(r) as StepNode[]).sort(byPlace));
    steps = rounds.flat();
  }
  const numberById: Record<string, number> = {};
  steps.forEach((n, i) => {
    numberById[n.id] = i + 1;
  });
  return { steps, rounds, numberById, roundById: hasCycle ? {} : rankById, hasLoop: hasCycle };
}

/** "Tidy up": every step into the column of its round, each column centred. */
export function tidy(g: WorkflowGraph): { graph: WorkflowGraph; ok: boolean } {
  const order = orderSteps(g);
  if (order.hasLoop || g.nodes.length === 0) return { graph: g, ok: false };
  const positions: Record<string, Point> = {};
  let minY = 0;
  order.rounds.forEach((round, r) => {
    round.forEach((n, i) => {
      const y = i * ROW - ((round.length - 1) * ROW) / 2;
      if (y < minY) minY = y;
      positions[n.id] = { x: r * COL, y };
    });
  });
  for (const id of Object.keys(positions)) positions[id] = { x: positions[id].x, y: positions[id].y - minY };
  return { graph: moveSteps(g, positions), ok: true };
}

// --- saving -----------------------------------------------------------------

/** The graph as the API wants it: every step has a name (the agent's, when empty). */
export function toApiGraph(g: WorkflowGraph, nameOf: (slug: string) => string): WorkflowGraph {
  return {
    schema_version: 1,
    nodes: g.nodes.map((n) => ({ ...n, title: n.title.trim() || nameOf(n.agent_slug) })),
    edges: g.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
  };
}

/** Same graph, same key; places are left out, so moving a step does not count as a change of meaning. */
export function structureKey(g: WorkflowGraph): string {
  return JSON.stringify([
    g.nodes.map((n) => [n.id, n.agent_slug, n.title, n.instruction, n.needs_approval]),
    g.edges.map((e) => [e.id, e.source, e.target]),
  ]);
}

/** Blanks like "[competitor]" that are still in the instructions, each once, with the step to open. */
export function openBlanks(g: Pick<WorkflowGraph, "nodes">): { text: string; stepId: string }[] {
  const out: { text: string; stepId: string }[] = [];
  for (const n of g.nodes) {
    // "[text](address)" is a link and "[1]" a source, not a blank.
    for (const m of (n.instruction ?? "").matchAll(/\[([^[\]\n]*[a-zA-Z][^[\]\n]*)\](?!\()/g)) {
      const text = `[${m[1].trim()}]`;
      if (!out.some((b) => b.text === text)) out.push({ text, stepId: n.id });
    }
  }
  return out;
}

/** A graph read from the server, tolerant of missing pieces. */
export function readGraph(raw: unknown): WorkflowGraph {
  const r = (raw ?? {}) as { nodes?: unknown; edges?: unknown };
  const nodes = Array.isArray(r.nodes) ? (r.nodes as Partial<StepNode>[]) : [];
  const edges = Array.isArray(r.edges) ? (r.edges as Partial<StepEdge>[]) : [];
  return {
    schema_version: 1,
    nodes: nodes
      .filter((n): n is Partial<StepNode> & { id: string } => typeof n?.id === "string")
      .map((n) => ({
        id: n.id,
        agent_slug: n.agent_slug ?? "",
        title: n.title ?? "",
        instruction: n.instruction ?? "",
        needs_approval: Boolean(n.needs_approval),
        position: { x: Number(n.position?.x) || 0, y: Number(n.position?.y) || 0 },
      })),
    edges: edges
      .filter((e): e is StepEdge => typeof e?.id === "string" && typeof e.source === "string" && typeof e.target === "string")
      .map((e) => ({ id: e.id, source: e.source, target: e.target })),
  };
}
