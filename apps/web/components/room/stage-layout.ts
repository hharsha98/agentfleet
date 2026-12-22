// Pure layout helpers for <Stage>. Positions are percentages of the stage box
// (x to the right, y downwards), so a page can lay out its tiles without
// measuring anything. Links are drawn in pixels, so the last helper turns two
// pixel centres and two tile radii into a trimmed, gently curved path.

export type Point = { x: number; y: number };

const round = (n: number) => Math.round(n * 100) / 100;

/** Tiles on an ellipse. 0 degrees is 3 o'clock; the default starts at 12. */
export function orbit(
  count: number,
  opts: { cx?: number; cy?: number; rx?: number; ry?: number; startDeg?: number } = {},
): Point[] {
  const { cx = 50, cy = 50, rx = 34, ry = 30, startDeg = -90 } = opts;
  return Array.from({ length: count }, (_, i) => {
    const rad = ((startDeg + (360 / Math.max(1, count)) * i) * Math.PI) / 180;
    return { x: round(cx + rx * Math.cos(rad)), y: round(cy + ry * Math.sin(rad)) };
  });
}

// Three tile scales, picked from the stage's own width: a phone-sized stage
// gets one size smaller, a wide one gets bigger tiles so it never looks empty.
export const STAGE_SIZES = {
  small: { tile: { sm: 34, md: 40, lg: 54 }, icon: { sm: 16, md: 19, lg: 26 } },
  normal: { tile: { sm: 40, md: 54, lg: 78 }, icon: { sm: 18, md: 24, lg: 34 } },
  roomy: { tile: { sm: 46, md: 62, lg: 88 }, icon: { sm: 20, md: 27, lg: 38 } },
} as const;

/** A width of 0 means "not measured yet". */
export function stageScale(width: number): keyof typeof STAGE_SIZES {
  if (width > 0 && width < 480) return "small";
  return width >= 880 ? "roomy" : "normal";
}

/** The widest a name gets anywhere, in pixels. */
export const NAME_LIMIT = { lg: 208, md: 136, phone: 84 } as const;

/**
 * How wide the name of the tile at `x` percent may get, in pixels: it stays
 * inside the picture and, when `share` percent is given, off its neighbour.
 */
export function nameRoom(x: number, width: number, share = 100): number {
  const toEdge = (Math.min(x, 100 - x) / 100) * width;
  return Math.max(52, Math.floor(Math.min(2 * toEdge - 8, share < 100 ? (share / 100) * width - 6 : Infinity)));
}

/** Tiles in a horizontal line. One tile sits in the middle of the span. */
export function row(count: number, opts: { y?: number; from?: number; to?: number } = {}): Point[] {
  const { y = 50, from = 12, to = 88 } = opts;
  return Array.from({ length: count }, (_, i) => ({
    x: round(count === 1 ? (from + to) / 2 : from + ((to - from) * i) / (count - 1)),
    y,
  }));
}

/** Tiles in a vertical line. */
export function column(count: number, opts: { x?: number; from?: number; to?: number } = {}): Point[] {
  const { x = 50, from = 14, to = 86 } = opts;
  return Array.from({ length: count }, (_, i) => ({
    x,
    y: round(count === 1 ? (from + to) / 2 : from + ((to - from) * i) / (count - 1)),
  }));
}

/**
 * A left-to-right plan. Each inner list is one wave: ids in the same wave
 * stand in one column, and later waves stand further right.
 */
export function waves(
  levels: string[][],
  opts: { from?: number; to?: number; top?: number; bottom?: number } = {},
): Record<string, Point> {
  const { from = 12, to = 88, top = 22, bottom = 78 } = opts;
  const out: Record<string, Point> = {};
  levels.forEach((ids, level) => {
    const x = round(levels.length === 1 ? (from + to) / 2 : from + ((to - from) * level) / (levels.length - 1));
    ids.forEach((id, i) => {
      out[id] = { x, y: round(ids.length === 1 ? (top + bottom) / 2 : top + ((bottom - top) * i) / (ids.length - 1)) };
    });
  });
  return out;
}

export type LinkGeometry = {
  /** SVG path data, in pixels. */
  d: string;
  /** Where the label sits, in pixels. */
  mid: Point;
  /** The trimmed start and end, in pixels. */
  start: Point;
  end: Point;
};

/**
 * A link between two tile centres (pixels). It starts and ends at the tile
 * edges (radius plus a small gap) and bends sideways by `bend` percent of its
 * length (positive bends to the right of the direction of travel).
 */
export function linkGeometry(a: Point, b: Point, ra: number, rb: number, bend = 0): LinkGeometry {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const off = (len * bend) / 100;
  // Control point: the middle of the chord pushed sideways.
  const cp = { x: (a.x + b.x) / 2 - uy * off, y: (a.y + b.y) / 2 + ux * off };
  // Trim along the first and last part of the curve, not the chord, so the
  // line meets the tile edge even when it is bent.
  const dirA = unit(cp.x - a.x, cp.y - a.y, ux, uy);
  const dirB = unit(b.x - cp.x, b.y - cp.y, ux, uy);
  const gap = 4;
  const start = { x: a.x + dirA.x * (ra + gap), y: a.y + dirA.y * (ra + gap) };
  const end = { x: b.x - dirB.x * (rb + gap), y: b.y - dirB.y * (rb + gap) };
  const mid = { x: 0.25 * start.x + 0.5 * cp.x + 0.25 * end.x, y: 0.25 * start.y + 0.5 * cp.y + 0.25 * end.y };
  const d =
    bend === 0
      ? `M ${f(start.x)} ${f(start.y)} L ${f(end.x)} ${f(end.y)}`
      : `M ${f(start.x)} ${f(start.y)} Q ${f(cp.x)} ${f(cp.y)} ${f(end.x)} ${f(end.y)}`;
  return { d, mid, start, end };
}

/** True when the tiles are so close that a link would be shorter than a dot. */
export function linkTooShort(a: Point, b: Point, ra: number, rb: number): boolean {
  return Math.hypot(b.x - a.x, b.y - a.y) < ra + rb + 12;
}

function unit(x: number, y: number, fx: number, fy: number): Point {
  const l = Math.hypot(x, y);
  return l < 1e-6 ? { x: fx, y: fy } : { x: x / l, y: y / l };
}

function f(n: number): string {
  return String(Math.round(n * 10) / 10);
}
