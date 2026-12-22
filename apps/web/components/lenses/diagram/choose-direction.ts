// Lays a diagram out left-to-right and top-to-bottom and keeps the one that
// shows bigger in the frame. Whatever direction the author wrote is only a
// hint: what matters is that the whole drawing is readable at first sight.

import { layoutDiagram, SPACINGS, type Layout } from "./layout-diagram";
import type { ParsedDiagram } from "./parse-mermaid";

export type Pick = { layout: Layout; direction: "LR" | "TB"; fit: number };

/** The scale at which the whole layout fits a frame of this size. */
export function fitScale(layout: Pick["layout"], width: number, height: number): number {
  return Math.min(width / Math.max(layout.width, 1), height / Math.max(layout.height, 1));
}

/**
 * The frame can grow with the drawing up to `maxHeight`, so the best a layout
 * can do is the scale where it fits width and that maximum height. The larger
 * scale wins; on a tie the author's own direction does.
 */
export function pickLayout(
  both: { LR: Layout; TB: Layout },
  width: number,
  maxHeight: number,
  preferred: ParsedDiagram["direction"] = "TB",
): Pick {
  const lr = fitScale(both.LR, width, maxHeight);
  const tb = fitScale(both.TB, width, maxHeight);
  const preferLR = preferred === "LR" || preferred === "RL";
  const useLR = lr > tb + 1e-6 || (Math.abs(lr - tb) <= 1e-6 && preferLR);
  return useLR ? { layout: both.LR, direction: "LR", fit: lr } : { layout: both.TB, direction: "TB", fit: tb };
}

/** Both directions at every spacing, loosest first. */
export function layoutAll(d: ParsedDiagram): { LR: Layout; TB: Layout }[] {
  return SPACINGS.map((spacing) => ({
    LR: layoutDiagram({ ...d, direction: "LR" }, spacing),
    TB: layoutDiagram({ ...d, direction: "TB" }, spacing),
  }));
}

/** Text is 15 px at scale 1, so below 0.8 it drops under 12 px. */
export const MIN_READABLE = 0.8;

/**
 * Takes the loosest spacing at which the whole drawing fits at a readable size
 * (in the better direction). If none does, the tightest spacing with its best
 * direction is returned, and the caller shows "See all of it".
 */
export function pickDense(
  all: readonly { LR: Layout; TB: Layout }[],
  width: number,
  maxHeight: number,
  preferred: ParsedDiagram["direction"] = "TB",
): Pick & { level: number; readable: boolean } {
  let last: Pick = pickLayout(all[0], width, maxHeight, preferred);
  for (let level = 0; level < all.length; level++) {
    const p = pickLayout(all[level], width, maxHeight, preferred);
    last = p;
    if (p.fit >= MIN_READABLE) return { ...p, level, readable: true };
  }
  return { ...last, level: all.length - 1, readable: false };
}
