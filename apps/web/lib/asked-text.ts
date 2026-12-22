// A visitor's question as the visitor knows it. The saved text can carry a
// marker or a note for the agent; no page shows those.

/** Goes behind a spoken question so that the answer suits the ear. */
export const SPOKEN_NOTE = " (I am talking to you out loud, so please answer briefly, in plain spoken sentences.)";

/** Enough of the note to be sure that it is the note, also when a preview cuts it short. */
const SURE = 8;

export function askedText(saved: string): string {
  const text = saved.replace(/^\s*\[demo\]\s*/i, "").trim();
  const at = text.indexOf(SPOKEN_NOTE.slice(0, 22));
  if (at >= 0) return text.slice(0, at).trim();
  if (!text.endsWith("…")) return text;
  const start = text.slice(0, -1);
  for (let n = 21; n >= SURE; n--) {
    if (start.endsWith(SPOKEN_NOTE.slice(0, n))) return start.slice(0, -n).trim();
  }
  return text;
}
