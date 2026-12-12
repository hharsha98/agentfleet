// Pure helpers for the kit. No React in here, so they can be unit tested with
// `npx tsx --test components/kit/kit-logic.test.ts`.

/** "8 s", "1 min 05 s", "1 h 02 min". Whole seconds, never negative. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  if (total < 60) return `${total} s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return `${minutes} min ${String(seconds).padStart(2, "0")} s`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/** Elapsed milliseconds: stops at `endedAt` when given, else counts to `now`. */
export function elapsedMs(startedAt: number, endedAt: number | undefined, now: number): number {
  return Math.max(0, (endedAt ?? now) - startedAt);
}

/** Trim and collapse inner whitespace. */
export function normalizeChip(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export type AddChipResult = {
  list: string[];
  added: boolean;
  reason?: "empty" | "duplicate" | "max";
};

/** Add a custom chip. Duplicates are ignored case-insensitively. */
export function addChip(list: string[], text: string, max: number): AddChipResult {
  const value = normalizeChip(text);
  if (!value) return { list, added: false, reason: "empty" };
  if (list.some((x) => x.toLowerCase() === value.toLowerCase())) {
    return { list, added: false, reason: "duplicate" };
  }
  if (list.length >= max) return { list, added: false, reason: "max" };
  return { list: [...list, value], added: true };
}

export function removeChip(list: string[], value: string): string[] {
  return list.filter((x) => x !== value);
}

/** Toggle a value. Single mode picks it (or clears it when already picked). */
export function toggleChip(selected: string[], value: string, multi: boolean): string[] {
  const on = selected.includes(value);
  if (multi) return on ? selected.filter((x) => x !== value) : [...selected, value];
  return on ? [] : [value];
}

/**
 * Where a radiogroup moves on a key press. Skips disabled options and wraps.
 * Returns null for keys that do nothing.
 */
export function nextRadioIndex(
  key: string,
  current: number,
  disabled: boolean[],
): number | null {
  const n = disabled.length;
  if (n === 0) return null;
  const enabled = (i: number) => !disabled[i];
  if (!disabled.some((d) => !d)) return null;
  if (key === "Home") return disabled.findIndex((_, i) => enabled(i));
  if (key === "End") {
    for (let i = n - 1; i >= 0; i--) if (enabled(i)) return i;
    return null;
  }
  const forward = key === "ArrowRight" || key === "ArrowDown";
  const backward = key === "ArrowLeft" || key === "ArrowUp";
  if (!forward && !backward) return null;
  const step = forward ? 1 : -1;
  let i = current;
  for (let k = 0; k < n; k++) {
    i = (i + step + n) % n;
    if (enabled(i)) return i;
  }
  return null;
}

/** "Step 2 of 4: Customize" for the narrow stepper. current is 0-based. */
export function stepSummary(current: number, labels: string[]): string {
  const safe = Math.min(Math.max(current, 0), Math.max(labels.length - 1, 0));
  return `Step ${safe + 1} of ${labels.length}: ${labels[safe] ?? ""}`;
}

/** Position of the slider value as 0..1 (used for the filled track). */
export function sliderFraction(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

/** Tab-trap target: returns the index to focus, or null to let the browser decide. */
export function trapTarget(
  count: number,
  activeIndex: number,
  shift: boolean,
): number | null {
  if (count === 0) return null;
  if (shift && activeIndex <= 0) return count - 1;
  if (!shift && activeIndex === count - 1) return 0;
  return null;
}

/** Join class names, skipping falsy values. */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
