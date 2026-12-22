"use client";

// FLIP: when a card changes place (a lane, or a position in a lane), it slides
// from where it was to where it is now. Only `transform` is animated (260 ms).
// Cards opt in with data-flip="<id>".

import { useLayoutEffect, useRef, type RefObject } from "react";

export function useFlip(container: RefObject<HTMLElement | null>, signature: string): void {
  const rects = useRef<Map<string, { x: number; y: number }>>(new Map());
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Positions are kept relative to the container, so scrolling in between does not matter.
    const origin = root.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const id = el.dataset.flip as string;
      const box = el.getBoundingClientRect();
      const now = { x: box.left - origin.left, y: box.top - origin.top };
      next.set(id, now);
      const before = rects.current.get(id);
      if (!before || calm) return;
      const dx = before.x - now.x;
      const dy = before.y - now.y;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      el.animate(
        [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
        { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    });
    rects.current = next;
  }, [container, signature]);
}
