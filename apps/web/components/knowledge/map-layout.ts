// Where everything sits on the knowledge map. Pure maths, no React.
// One tile per document, one dot per passage (60 at most) on rings around it.

export const MAX_DOTS = 60;

export type MapDoc = { id: string; count: number };

export type Dot = { ordinal: number; x: number; y: number };

export type DocCell = {
  id: string;
  /** Tile centre, in pixels of the plot. */
  cx: number;
  cy: number;
  tile: number;
  dots: Dot[];
  /** Passages that did not get a dot of their own. */
  more: number;
  /** Where the label goes (top edge, below the outer ring). */
  labelY: number;
};

export type Options = {
  /** Free strip above the documents (legend or the question). */
  top: number;
  /** Room for the name under each document. */
  label: number;
  minCell: number;
};

const SPACING = 12; // dots are 8 px wide, with a 24 px area to hit
const RING_STEP = 12;

/** Dots on rings from `inner` outwards; stops at `maxR` or at `want` dots. */
export function ringDots(want: number, inner: number, maxR: number): Dot[] {
  const dots: Dot[] = [];
  let ring = 0;
  for (let r = inner; r <= maxR && dots.length < want; r += RING_STEP) {
    const capacity = Math.max(6, Math.floor((2 * Math.PI * r) / SPACING));
    const here = Math.min(capacity, want - dots.length);
    // Spread a part-filled ring evenly, and turn each ring a little.
    const offset = ring * 0.55 - Math.PI / 2;
    for (let i = 0; i < here; i++) {
      const a = offset + (i / here) * Math.PI * 2;
      dots.push({ ordinal: dots.length, x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    ring += 1;
  }
  return dots;
}

function gridFor(n: number, w: number, minCell: number): { cols: number; rows: number } {
  const maxCols = Math.max(1, Math.floor(w / minCell));
  const rows = Math.ceil(n / Math.min(n, maxCols));
  return { cols: Math.ceil(n / rows), rows };
}

/** Plot height: the base height, grown when many documents need more rows. */
export function plotHeight(n: number, w: number, base: number, opt: Options, minCellH: number): number {
  if (n === 0 || w <= 0) return base;
  const { rows } = gridFor(n, w, opt.minCell);
  return Math.max(base, opt.top + rows * minCellH);
}

export function layoutMap(docs: MapDoc[], w: number, h: number, opt: Options): DocCell[] {
  if (docs.length === 0 || w <= 0 || h <= 0) return [];
  const n = docs.length;
  const usableH = Math.max(40, h - opt.top);
  // Fewest rows that still give every document a cell at least minCell wide.
  const { cols, rows } = gridFor(n, w, opt.minCell);
  const cellW = w / cols;
  const cellH = usableH / rows;
  const out: DocCell[] = [];
  docs.forEach((doc, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? n - row * cols : cols;
    const col = i - row * cols;
    // The last row is centred.
    const x0 = (w - inRow * cellW) / 2 + col * cellW;
    const cx = x0 + cellW / 2;
    const bodyH = cellH - opt.label;
    const cy = opt.top + row * cellH + bodyH / 2;
    const maxR = Math.max(0, Math.min(cellW / 2 - 10, bodyH / 2 - 4));
    const tile = Math.max(26, Math.min(58, Math.round(maxR * 0.62)));
    const inner = tile / 2 + 13;
    const want = Math.min(doc.count, MAX_DOTS);
    const dots = maxR > inner ? ringDots(want, inner, maxR) : [];
    out.push({
      id: doc.id,
      cx,
      cy,
      tile,
      dots,
      more: Math.max(0, doc.count - dots.length),
      labelY: opt.top + row * cellH + bodyH,
    });
  });
  return out;
}

export type DotHit = { docId: string; ordinal: number; dist: number };

/** The dot nearest to (x, y), if one is within `reach` pixels. */
export function nearestDot(cells: DocCell[], x: number, y: number, reach: number): DotHit | null {
  let best: DotHit | null = null;
  for (const c of cells) {
    // Cheap reject: the pointer is far from this whole cluster.
    const far = (c.dots.length ? Math.hypot(...[c.dots[c.dots.length - 1].x, c.dots[c.dots.length - 1].y]) : c.tile) + reach;
    if (Math.hypot(x - c.cx, y - c.cy) > far + 4) continue;
    for (const d of c.dots) {
      const dist = Math.hypot(x - (c.cx + d.x), y - (c.cy + d.y));
      if (dist <= reach && (!best || dist < best.dist)) best = { docId: c.id, ordinal: d.ordinal, dist };
    }
  }
  return best;
}
