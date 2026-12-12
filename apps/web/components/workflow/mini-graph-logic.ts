// Pure layout for the small workflow preview on the Workflows cards (no
// React). It places each step in the column of its wave (the same rank the
// builder prints on every node) and stacks parallel steps, then returns
// plain numbers for an SVG. Tested with
// `npx tsx --test components/workflow/mini-graph-logic.test.ts`.
import { builderWaveRanks } from "./layout";

export const MINI_NODE_W = 34;
export const MINI_NODE_H = 16;
export const MINI_COL_GAP = 30;
export const MINI_ROW_GAP = 12;
export const MINI_PAD = 6;

export type MiniInputNode = { id: string; agent_slug?: string; needs_approval?: boolean };
export type MiniInputEdge = { id?: string; source: string; target: string };

export type MiniNode = {
  id: string;
  slug: string;
  needsApproval: boolean;
  x: number;
  y: number;
  wave: number;
};

export type MiniEdge = {
  key: string;
  /** SVG path: a gentle S-curve from the right edge of one step to the left edge of the next. */
  d: string;
};

export type MiniGraph = {
  width: number;
  height: number;
  nodes: MiniNode[];
  edges: MiniEdge[];
  waveCount: number;
  /** True when steps depend on each other in a loop (no real waves). */
  hasCycle: boolean;
};

export function layoutMiniGraph(nodes: MiniInputNode[], edges: MiniInputEdge[]): MiniGraph {
  // Skip anything without a usable id, and duplicate ids: the preview must
  // never throw on odd data.
  const seen = new Set<string>();
  const list = (nodes ?? []).filter((n) => {
    if (!n || typeof n.id !== "string" || seen.has(n.id)) return false;
    seen.add(n.id);
    return true;
  });
  if (list.length === 0) {
    return { width: 0, height: 0, nodes: [], edges: [], waveCount: 0, hasCycle: false };
  }
  const ids = list.map((n) => n.id);
  const safeEdges = (edges ?? []).filter((e) => e && typeof e.source === "string" && typeof e.target === "string");
  const { rankById, hasCycle } = builderWaveRanks(ids, safeEdges);

  const byRank = new Map<number, string[]>();
  for (const id of ids) {
    const rank = hasCycle ? 0 : (rankById[id] ?? 0);
    const group = byRank.get(rank);
    if (group) group.push(id);
    else byRank.set(rank, [id]);
  }
  const ranks = [...byRank.keys()].sort((a, b) => a - b);
  const rows = Math.max(...[...byRank.values()].map((g) => g.length));
  const stepY = MINI_NODE_H + MINI_ROW_GAP;
  const innerH = (rows - 1) * stepY + MINI_NODE_H;
  const innerW = (ranks.length - 1) * (MINI_NODE_W + MINI_COL_GAP) + MINI_NODE_W;

  const pos = new Map<string, MiniNode>();
  const byId = new Map(list.map((n) => [n.id, n]));
  ranks.forEach((rank, col) => {
    const group = byRank.get(rank) ?? [];
    // Centre each column on the middle row, so a fan-in sits between its inputs.
    const offset = ((rows - group.length) * stepY) / 2;
    group.forEach((id, i) => {
      const src = byId.get(id);
      pos.set(id, {
        id,
        slug: src?.agent_slug ?? "",
        needsApproval: !!src?.needs_approval,
        x: MINI_PAD + col * (MINI_NODE_W + MINI_COL_GAP),
        y: MINI_PAD + offset + i * stepY,
        wave: rank,
      });
    });
  });

  const seenPairs = new Set<string>();
  const miniEdges: MiniEdge[] = [];
  for (const e of safeEdges) {
    const a = pos.get(e.source);
    const b = pos.get(e.target);
    if (!a || !b || a.id === b.id) continue;
    const key = `${e.source}>${e.target}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    const x1 = a.x + MINI_NODE_W;
    const y1 = a.y + MINI_NODE_H / 2;
    const x2 = b.x;
    const y2 = b.y + MINI_NODE_H / 2;
    const mid = (x1 + x2) / 2;
    miniEdges.push({
      key,
      d: `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`,
    });
  }

  return {
    width: innerW + MINI_PAD * 2,
    height: innerH + MINI_PAD * 2,
    nodes: [...pos.values()],
    edges: miniEdges,
    waveCount: hasCycle ? 0 : ranks.length,
    hasCycle,
  };
}
