// Turns a parsed flowchart into positions, without a layout library.
// Steps: break cycles, rank by longest path, add invisible stepping stones for
// long links, order each rank by barycenter sweeps (keeping subgraph members
// together), place along the rank with a no-overlap least-squares pass, then
// turn it into x/y for the chosen direction and draw boxes around subgraphs.

import { chooseSides, type Side } from "./edge-geometry";
import {
  insideGroup,
  type DiagramEdge,
  type DiagramGroup,
  type DiagramNode,
  type Direction,
  type ParsedDiagram,
  type Shape,
} from "./parse-mermaid";

export type LayoutNode = DiagramNode & {
  x: number;
  y: number;
  w: number;
  h: number;
  /** The label split into the lines it is drawn in. */
  lines: string[];
  rank: number;
};

export type LayoutGroup = { id: string; label: string; x: number; y: number; w: number; h: number; depth: number };

export type LayoutEdge = DiagramEdge & {
  sourceSide: Side;
  targetSide: Side;
  /** -1 or 1 when two links run between the same two boxes, so they do not overlap. */
  lane: number;
};

export type Layout = {
  direction: Direction;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  groups: LayoutGroup[];
  width: number;
  height: number;
  /** The padding used around group boxes, so boxes follow a dragged part the same way. */
  groupPad?: number;
};

/** How tight a drawing is packed: the gap between rows and the padding inside group boxes. */
export type Spacing = { rowGap: number; groupPad: number };
export const SPACINGS: readonly Spacing[] = [
  { rowGap: 76, groupPad: 22 },
  { rowGap: 52, groupPad: 16 },
  { rowGap: 36, groupPad: 12 },
];

const LINE_H = 18;
/** Inside a box, beside the name: the padding, the picture, the gap and the border. */
const BESIDE_NAME = 66;

/** How wide a name is at 15 px, a little generous (measured in the browser: "i" 3.6 px, "e" 8.5 px, "W" 14.4 px). */
function nameWidth(line: string): number {
  let w = 0;
  for (const c of line) {
    if (/[ijl I.,:;'|!]/.test(c)) w += 4.2;
    else if (/[ftr()[\]1/-]/.test(c)) w += 6;
    else if (/[mwMW@%]/.test(c)) w += 13.8;
    else if (/[a-z_+]/.test(c)) w += 8.8;
    else w += 10.6;
  }
  return w;
}

/** Break a label into lines of about `max` characters at word boundaries. */
export function wrapLabel(label: string, max = 24): string[] {
  const out: string[] = [];
  for (const raw of label.split("\n")) {
    const words = raw.split(" ").filter(Boolean);
    let line = "";
    for (const w of words) {
      if (line && (line + " " + w).length > max) {
        out.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

export function nodeSize(label: string, shape: Shape): { w: number; h: number; lines: string[] } {
  const lines = wrapLabel(label);
  let w = Math.min(340, Math.max(128, ...lines.map((l) => nameWidth(l) + BESIDE_NAME)));
  let h = 52 + (lines.length - 1) * LINE_H;
  if (shape === "diamond") {
    w += 36;
    h += 20;
  } else if (shape === "circle") {
    const s = Math.max(w * 0.8, h + 14);
    w = s;
    h = s;
  } else if (shape === "cylinder") {
    h += 10;
  }
  return { w: Math.round(w), h: Math.round(h), lines };
}

// -- Ranking -----------------------------------------------------------------

function findReversed(out: number[][], order: number[]): Set<string> {
  const state = new Array<number>(out.length).fill(0);
  const back = new Set<string>();
  for (const root of order) {
    if (state[root] !== 0) continue;
    const stack: [number, number][] = [[root, 0]];
    state[root] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, i] = top;
      if (i < out[v].length) {
        top[1]++;
        const w = out[v][i];
        if (state[w] === 1) back.add(`${v}>${w}`);
        else if (state[w] === 0) {
          state[w] = 1;
          stack.push([w, 0]);
        }
      } else {
        state[v] = 2;
        stack.pop();
      }
    }
  }
  return back;
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/** Least-squares positions that keep the order and the minimum gaps (pool adjacent violators). */
function resolve(desired: number[], offsets: number[]): number[] {
  const y = desired.map((d, k) => d - offsets[k]);
  const blocks: { sum: number; n: number }[] = [];
  for (const v of y) {
    blocks.push({ sum: v, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  }
  const q: number[] = [];
  for (const b of blocks) for (let i = 0; i < b.n; i++) q.push(b.sum / b.n);
  return q.map((v, k) => v + offsets[k]);
}


// -- Subgraph boxes -------------------------------------------------------------

const GROUP_PAD = 22;
const GROUP_HEADER = 30;

export function groupDepth(groups: DiagramGroup[], id: string): number {
  let depth = 0;
  let cur = groups.find((g) => g.id === id)?.parent;
  while (cur && depth < 20) {
    depth++;
    cur = groups.find((g) => g.id === cur)?.parent;
  }
  return depth;
}

/**
 * A box around each subgraph: its direct members plus the boxes of the
 * subgraphs inside it, grown by a margin and a title strip. Used by the layout
 * and again while a part is being dragged, so the boxes follow.
 */
export function groupBoxes(
  groups: DiagramGroup[],
  nodes: { group?: string; x: number; y: number; w: number; h: number }[],
  pad: number = GROUP_PAD,
): Map<string, { x: number; y: number; w: number; h: number }> {
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  const byDepth = [...groups].sort((a, b) => groupDepth(groups, b.id) - groupDepth(groups, a.id));
  for (const g of byDepth) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const grow = (a: number, b: number, c: number, e: number) => {
      x0 = Math.min(x0, a);
      y0 = Math.min(y0, b);
      x1 = Math.max(x1, c);
      y1 = Math.max(y1, e);
    };
    for (const node of nodes) if (node.group === g.id) grow(node.x, node.y, node.x + node.w, node.y + node.h);
    for (const child of groups) {
      const cb = child.parent === g.id ? boxes.get(child.id) : undefined;
      if (cb) grow(cb.x, cb.y, cb.x + cb.w, cb.y + cb.h);
    }
    if (x0 === Infinity) continue;
    boxes.set(g.id, {
      x: x0 - pad,
      y: y0 - pad - GROUP_HEADER,
      w: x1 - x0 + pad * 2,
      h: y1 - y0 + pad * 2 + GROUP_HEADER,
    });
  }
  return boxes;
}


/**
 * Ranks that keep subgraphs in their own bands. A subgraph (or a lone box) is a
 * unit: units are ordered by the links between them, and inside a unit boxes are
 * ordered by their own links. Returns null when the units link in a circle,
 * and the plain ranking is used instead.
 */
function bandRanks(n: number, dag: [number, number][], unit: string[]): number[] | null {
  const units = [...new Set(unit)];
  const unitIdx = new Map(units.map((u, i) => [u, i]));
  const uSucc: Set<number>[] = units.map(() => new Set());
  const uIn = new Array<number>(units.length).fill(0);
  for (const [a, b] of dag) {
    const ua = unitIdx.get(unit[a]) as number;
    const ub = unitIdx.get(unit[b]) as number;
    if (ua !== ub && !uSucc[ua].has(ub)) {
      uSucc[ua].add(ub);
      uIn[ub]++;
    }
  }
  const level = new Array<number>(units.length).fill(0);
  const queue = units.map((_, i) => i).filter((i) => uIn[i] === 0);
  let seen = 0;
  while (queue.length) {
    const u = queue.shift() as number;
    seen++;
    for (const v of uSucc[u]) {
      level[v] = Math.max(level[v], level[u] + 1);
      if (--uIn[v] === 0) queue.push(v);
    }
  }
  if (seen !== units.length) return null;

  // Depth of each box inside its own unit (longest path over links inside the unit).
  const local = new Array<number>(n).fill(0);
  const inner: number[][] = Array.from({ length: n }, () => []);
  const innerIn = new Array<number>(n).fill(0);
  for (const [a, b] of dag) {
    if (unit[a] === unit[b]) {
      inner[a].push(b);
      innerIn[b]++;
    }
  }
  const order = [...Array(n).keys()].filter((i) => innerIn[i] === 0);
  for (let k = 0; k < order.length; k++) {
    const a = order[k];
    for (const b of inner[a]) {
      local[b] = Math.max(local[b], local[a] + 1);
      if (--innerIn[b] === 0) order.push(b);
    }
  }

  const levels = Math.max(...level) + 1;
  const bandSize = new Array<number>(levels).fill(1);
  for (let i = 0; i < n; i++) {
    const l = level[unitIdx.get(unit[i]) as number];
    bandSize[l] = Math.max(bandSize[l], local[i] + 1);
  }
  const start: number[] = [];
  let at = 0;
  for (const size of bandSize) {
    start.push(at);
    at += size;
  }
  return Array.from({ length: n }, (_, i) => start[level[unitIdx.get(unit[i]) as number]] + local[i]);
}

// -- The layout ---------------------------------------------------------------

export function layoutDiagram(d: ParsedDiagram, spacing?: Spacing): Layout {
  const horizontal = d.direction === "LR" || d.direction === "RL";
  const n = d.nodes.length;
  const idx = new Map(d.nodes.map((node, i) => [node.id, i]));
  const sizes = d.nodes.map((node) => nodeSize(node.label, node.shape));

  // Unique links between different nodes.
  const out: number[][] = d.nodes.map(() => []);
  const indeg = new Array<number>(n).fill(0);
  const seen = new Set<string>();
  for (const e of d.edges) {
    const a = idx.get(e.from);
    const b = idx.get(e.to);
    if (a === undefined || b === undefined || a === b || seen.has(`${a}>${b}`)) continue;
    seen.add(`${a}>${b}`);
    out[a].push(b);
    indeg[b]++;
  }

  // Start the walk at the nodes nobody points to, so the flow reads naturally.
  const startOrder = [...d.nodes.keys()].sort((a, b) => (indeg[a] === 0 ? 0 : 1) - (indeg[b] === 0 ? 0 : 1) || a - b);
  const reversed = findReversed(out, startOrder);
  const dag: [number, number][] = [];
  const dagSeen = new Set<string>();
  for (let a = 0; a < n; a++) {
    for (const b of out[a]) {
      const [u, v] = reversed.has(`${a}>${b}`) ? [b, a] : [a, b];
      if (u === v || dagSeen.has(`${u}>${v}`)) continue;
      dagSeen.add(`${u}>${v}`);
      dag.push([u, v]);
    }
  }

  // Longest-path ranks (Kahn order), then pull lone sources next to what they feed.
  const succ: number[][] = d.nodes.map(() => []);
  const pred: number[][] = d.nodes.map(() => []);
  for (const [u, v] of dag) {
    succ[u].push(v);
    pred[v].push(u);
  }
  const remaining = pred.map((p) => p.length);
  const topo: number[] = [];
  const queue = [...d.nodes.keys()].filter((i) => remaining[i] === 0);
  const rank = new Array<number>(n).fill(0);
  while (queue.length) {
    const u = queue.shift() as number;
    topo.push(u);
    for (const v of succ[u]) {
      rank[v] = Math.max(rank[v], rank[u] + 1);
      if (--remaining[v] === 0) queue.push(v);
    }
  }
  for (const u of [...topo].reverse()) {
    if (pred[u].length === 0 && succ[u].length > 0) rank[u] = Math.min(...succ[u].map((v) => rank[v])) - 1;
  }
  if (d.groups.length > 0) {
    const topGroup = (i: number): string => {
      let cur = d.nodes[i].group;
      let top = cur;
      const guard = new Set<string>();
      while (cur && !guard.has(cur)) {
        guard.add(cur);
        top = cur;
        cur = d.groups.find((g) => g.id === cur)?.parent;
      }
      return top ? `g:${top}` : `n:${i}`;
    };
    const banded = bandRanks(n, dag, d.nodes.map((_, i) => topGroup(i)));
    if (banded) for (let i = 0; i < n; i++) rank[i] = banded[i];
  }

  // Items are real nodes first, then the stepping stones for long links.
  const itemRank = [...rank];
  const up: number[][] = d.nodes.map(() => []);
  const down: number[][] = d.nodes.map(() => []);
  const isDummy: boolean[] = new Array<boolean>(n).fill(false);
  for (const [u, v] of dag) {
    let prev = u;
    for (let r = rank[u] + 1; r < rank[v]; r++) {
      const id = itemRank.length;
      itemRank.push(r);
      up.push([]);
      down.push([]);
      isDummy.push(true);
      down[prev].push(id);
      up[id].push(prev);
      prev = id;
    }
    down[prev].push(v);
    up[v].push(prev);
  }
  const total = itemRank.length;
  const maxRank = Math.max(0, ...itemRank);

  const chainOf = (i: number): string[] => {
    if (isDummy[i]) return [];
    const chain: string[] = [];
    let cur = d.nodes[i].group;
    const guard = new Set<string>();
    while (cur && !guard.has(cur)) {
      chain.unshift(cur);
      guard.add(cur);
      cur = d.groups.find((g) => g.id === cur)?.parent;
    }
    return chain;
  };
  const chains = Array.from({ length: total }, (_, i) => chainOf(i));
  const orderSize = Array.from({ length: total }, (_, i) =>
    isDummy[i] ? 8 : horizontal ? sizes[i].h : sizes[i].w,
  );

  // Order inside each rank.
  const layers: number[][] = Array.from({ length: maxRank + 1 }, () => []);
  for (let i = 0; i < total; i++) layers[itemRank[i]].push(i);
  const ord = new Array<number>(total).fill(0);
  const reindex = () => layers.forEach((l) => l.forEach((item, k) => (ord[item] = k)));
  reindex();

  const arrange = (items: number[], depth: number, bary: (i: number) => number): number[] => {
    const buckets = new Map<string, number[]>();
    for (const i of items) {
      const key = chains[i][depth] ?? `#${i}`;
      buckets.set(key, [...(buckets.get(key) ?? []), i]);
    }
    const rows = [...buckets.entries()].map(([key, members]) => ({
      key,
      members,
      b: mean(members.map(bary)),
      first: Math.min(...members.map((m) => ord[m])),
    }));
    rows.sort((a, b) => a.b - b.b || a.first - b.first);
    return rows.flatMap((r) => (r.key.startsWith("#") ? r.members : arrange(r.members, depth + 1, bary)));
  };

  const sweep = (r: number, neighbours: number[][]) => {
    const bary = (i: number) => (neighbours[i].length ? mean(neighbours[i].map((p) => ord[p])) : ord[i]);
    layers[r] = arrange(layers[r], 0, bary);
    layers[r].forEach((item, k) => (ord[item] = k));
  };
  for (let pass = 0; pass < 6; pass++) {
    for (let r = 1; r <= maxRank; r++) sweep(r, up);
    for (let r = maxRank - 1; r >= 0; r--) sweep(r, down);
  }
  // One more pass so the first rank also follows its neighbours.
  for (let r = 0; r <= maxRank; r++) sweep(r, down);

  // Place along the rank.
  const gap = (a: number, b: number) => {
    if (isDummy[a] || isDummy[b]) return 14;
    return chains[a].join("/") === chains[b].join("/") ? (horizontal ? 30 : 38) : 62;
  };
  const offsetsOf = (layer: number[]) => {
    const off = [0];
    for (let k = 1; k < layer.length; k++) {
      off.push(off[k - 1] + (orderSize[layer[k - 1]] + orderSize[layer[k]]) / 2 + gap(layer[k - 1], layer[k]));
    }
    return off;
  };
  const pos = new Array<number>(total).fill(0);
  for (const layer of layers) {
    const off = offsetsOf(layer);
    layer.forEach((item, k) => (pos[item] = off[k]));
  }
  const place = (r: number, neighbours: number[][] | null) => {
    const layer = layers[r];
    if (layer.length === 0) return;
    const desired = layer.map((i) => {
      const ns = neighbours ? neighbours[i] : [...up[i], ...down[i]];
      return ns.length ? mean(ns.map((p) => pos[p])) : pos[i];
    });
    const placed = resolve(desired, offsetsOf(layer));
    layer.forEach((item, k) => (pos[item] = placed[k]));
  };
  for (let pass = 0; pass < 8; pass++) {
    for (let r = 1; r <= maxRank; r++) place(r, up);
    for (let r = maxRank - 1; r >= 0; r--) place(r, down);
  }
  for (let r = 0; r <= maxRank; r++) place(r, null);

  // Along the flow.
  const rankThickness = layers.map((layer) =>
    Math.max(0, ...layer.filter((i) => !isDummy[i]).map((i) => (horizontal ? sizes[i].w : sizes[i].h))),
  );
  const labelledGap = new Set<number>();
  for (const e of d.edges) {
    const a = idx.get(e.from);
    const b = idx.get(e.to);
    if (e.label && a !== undefined && b !== undefined) labelledGap.add(Math.min(rank[a], rank[b]));
  }
  const rankCentre: number[] = [];
  let cursor = 0;
  layers.forEach((_, r) => {
    const half = rankThickness[r] / 2;
    // With a spacing given, only a step between two different groups needs room
    // for the group boxes; a step inside one group (or no group) stays tight.
    const groupsIn = (k: number) => new Set(layers[k].filter((i) => !isDummy[i]).map((i) => d.nodes[i].group ?? ""));
    const sameBand = r > 0 && (() => {
      const a = groupsIn(r - 1);
      const b = groupsIn(r);
      return a.size === 1 && b.size === 1 && [...a][0] === [...b][0];
    })();
    const baseGap = spacing
      ? d.groups.length > 0 && !sameBand
        ? Math.max(spacing.rowGap, spacing.groupPad * 2 + GROUP_HEADER + 12)
        : spacing.rowGap
      : horizontal
        ? 96
        : d.groups.length > 0
          ? 88
          : 58;
    const before = r === 0 ? 0 : baseGap + (labelledGap.has(r - 1) ? 22 : 0);
    cursor += before + half;
    rankCentre.push(cursor);
    cursor += half;
  });
  const rankLength = cursor;

  const minPos = Math.min(...Array.from({ length: n }, (_, i) => pos[i] - orderSize[i] / 2));

  const nodes: LayoutNode[] = d.nodes.map((node, i) => {
    const along = pos[i] - minPos;
    let flow = rankCentre[rank[i]];
    if (d.direction === "BT" || d.direction === "RL") flow = rankLength - flow;
    const cx = horizontal ? flow : along;
    const cy = horizontal ? along : flow;
    const { w, h, lines } = sizes[i];
    return { ...node, x: cx - w / 2, y: cy - h / 2, w, h, lines, rank: rank[i] };
  });

  const depthOf = (id: string): number => groupDepth(d.groups, id);
  const groupPad = spacing?.groupPad ?? GROUP_PAD;
  const boxes = groupBoxes(d.groups, nodes, groupPad);

  // Shift everything so nothing sits at a negative position.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const nd of nodes) {
    minX = Math.min(minX, nd.x);
    minY = Math.min(minY, nd.y);
    maxX = Math.max(maxX, nd.x + nd.w);
    maxY = Math.max(maxY, nd.y + nd.h);
  }
  for (const b of boxes.values()) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  const MARGIN = 24;
  const dx = MARGIN - minX;
  const dy = MARGIN - minY;
  for (const nd of nodes) {
    nd.x = Math.round(nd.x + dx);
    nd.y = Math.round(nd.y + dy);
  }
  const groups: LayoutGroup[] = [];
  for (const g of d.groups) {
    const b = boxes.get(g.id);
    if (!b || !d.nodes.some((nd) => insideGroup(nd, g.id, d.groups))) continue;
    groups.push({
      id: g.id,
      label: g.label,
      x: Math.round(b.x + dx),
      y: Math.round(b.y + dy),
      w: Math.round(b.w),
      h: Math.round(b.h),
      depth: depthOf(g.id),
    });
  }
  groups.sort((a, b) => a.depth - b.depth);

  const byId = new Map(nodes.map((nd) => [nd.id, nd]));
  const pairs = new Set(d.edges.map((e) => `${e.from}>${e.to}`));
  const edges: LayoutEdge[] = d.edges
    .filter((e) => e.from !== e.to)
    .map((e) => {
      const a = byId.get(e.from);
      const b = byId.get(e.to);
      const [sourceSide, targetSide] =
        a && b ? chooseSides(a, b, d.direction) : (["bottom", "top"] as [Side, Side]);
      // Links in both directions between two boxes get side lanes.
      const lane = pairs.has(`${e.to}>${e.from}`) ? (e.from < e.to ? -1 : 1) : 0;
      return { ...e, sourceSide, targetSide, lane };
    });

  return {
    direction: d.direction,
    nodes,
    edges,
    groups,
    width: Math.round(maxX + dx + MARGIN),
    height: Math.round(maxY + dy + MARGIN),
    groupPad,
  };
}

// -- Walking the flow -----------------------------------------------------------

/**
 * The order the light walks in: waves of links, starting at the entry nodes
 * (nothing points to them). Cycles are cut so every link lights up once.
 */
export function flowWaves(d: ParsedDiagram): { edgeIds: string[][]; nodeIds: string[][] } {
  const incoming = new Set(d.edges.filter((e) => e.from !== e.to).map((e) => e.to));
  let frontier = d.nodes.filter((nd) => !incoming.has(nd.id)).map((nd) => nd.id);
  if (frontier.length === 0 && d.nodes.length > 0) frontier = [d.nodes[0].id];
  const visited = new Set(frontier);
  const lit = new Set<string>();
  const edgeIds: string[][] = [];
  const nodeIds: string[][] = [frontier];
  while (frontier.length) {
    const wave: string[] = [];
    const next: string[] = [];
    for (const e of d.edges) {
      if (lit.has(e.id) || !frontier.includes(e.from)) continue;
      lit.add(e.id);
      wave.push(e.id);
      if (!visited.has(e.to)) {
        visited.add(e.to);
        next.push(e.to);
      }
    }
    if (wave.length === 0) break;
    edgeIds.push(wave);
    nodeIds.push(next);
    frontier = next;
  }
  return { edgeIds, nodeIds };
}
