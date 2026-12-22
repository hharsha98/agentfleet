// Pure helpers for the "Show me around" tour: which step comes next when some
// targets are missing from the page, and where the explanation card goes.

export type Box = { top: number; left: number; width: number; height: number };

/** The next step in a direction that exists on the page, or null at either end. */
export function nextPresent(present: readonly boolean[], from: number, dir: 1 | -1): number | null {
  for (let i = from + dir; i >= 0 && i < present.length; i += dir) {
    if (present[i]) return i;
  }
  return null;
}

/** "2 of 4" for the step at `index` among the steps that are really on the page. */
export function stepLabel(present: readonly boolean[], index: number): string {
  const total = present.filter(Boolean).length;
  const position = present.slice(0, index + 1).filter(Boolean).length;
  return `${position} of ${total}`;
}

export type CardPlacement =
  | { kind: "sheet" }
  | { kind: "below" | "above" | "centre"; top: number; left: number };

/**
 * Where the card goes. On a phone it is pinned to the bottom ("sheet"). On a
 * wider screen it sits below the highlighted part, or above when there is no
 * room below, or in the middle when there is room in neither place.
 */
export function placeCard(
  target: Box,
  card: { width: number; height: number },
  viewport: { width: number; height: number },
  opts: { pad?: number; gap?: number; margin?: number; phone?: number } = {},
): CardPlacement {
  const { pad = 8, gap = 14, margin = 12, phone = 640 } = opts;
  if (viewport.width < phone) return { kind: "sheet" };

  const clampLeft = (x: number) => Math.min(Math.max(margin, x), viewport.width - card.width - margin);
  const left = clampLeft(target.left + target.width / 2 - card.width / 2);
  const below = target.top + target.height + pad + gap;
  if (below + card.height + margin <= viewport.height) return { kind: "below", top: below, left };
  const above = target.top - pad - gap - card.height;
  if (above >= margin) return { kind: "above", top: above, left };
  return {
    kind: "centre",
    top: Math.max(margin, (viewport.height - card.height) / 2),
    left: clampLeft((viewport.width - card.width) / 2),
  };
}
