// Where a small box beside a word goes so that all of it can be read: under the
// word, above it near the bottom of the screen, and never past an edge.

type Edges = { left: number; top: number; bottom: number };
type Size = { w: number; h: number };

const GAP = 6;
const EDGE = 8;

export function placeTip(word: Edges, tip: Size, view: Size): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(word.left, view.w - tip.w - EDGE));
  const under = word.bottom + GAP;
  const above = word.top - GAP - tip.h;
  if (under + tip.h <= view.h - EDGE) return { left, top: under };
  if (above >= EDGE) return { left, top: above };
  return { left, top: Math.max(EDGE, view.h - tip.h - EDGE) };
}
