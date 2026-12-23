"use client";

// The front page is not a <Room>, so nothing there feeds the pointer light of
// the cards (.lit). This does the same job with one listener for the page.

import { useEffect } from "react";

import { paintLit } from "@/components/room/lit-light";

export function PointerLight() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!fine.matches) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    function paint() {
      raf = 0;
      if (last) paintLit(last.target, last.clientX, last.clientY);
    }
    function onMove(e: PointerEvent) {
      last = e;
      if (!raf) raf = requestAnimationFrame(paint);
    }
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
