"use client";

// Words for fingers. On a phone nobody "points at" or "clicks" anything, so the
// hints say "tap" there. The server always writes the mouse words; the browser
// swaps them right after the page is on screen.

import { useMedia } from "./use-media";

/** True on devices without a mouse pointer (phones, most tablets). */
export function useTouch(): boolean {
  return useMedia("(hover: none)");
}

const SWAPS: readonly [RegExp, string][] = [
  [/\bPoint at\b/g, "Tap"],
  [/\bpoint at\b/g, "tap"],
  [/\bPoint to\b/g, "Tap"],
  [/\bpoint to\b/g, "tap"],
  [/\bHover over\b/g, "Tap"],
  [/\bhover over\b/g, "tap"],
  [/\bClick on\b/g, "Tap"],
  [/\bclick on\b/g, "tap"],
  [/\bClick\b/g, "Tap"],
  [/\bclick\b/g, "tap"],
];

/** The same hint in touch words: "Point at one to meet it" becomes "Tap one to meet it". */
export function tapWords(text: string): string {
  return SWAPS.reduce((out, [from, to]) => out.replace(from, to), text);
}
