// How a job's name and task are shown. Pure, so it can be tested.

/** A seeded sample job starts with "[demo]". Shown without it, plus a quiet "Sample" tag. */
export function displayName(name: string): { name: string; sample: boolean } {
  const m = /^\s*\[demo\]\s*/i.exec(name);
  return m ? { name: name.slice(m[0].length).trim() || name, sample: true } : { name: name.trim(), sample: false };
}

function squash(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase().replace(/[.!]+$/, "");
}

/** True when the name only repeats the task, so one of them is enough. */
export function sameSentence(name: string, goal: string): boolean {
  const a = squash(displayName(name).name);
  const b = squash(goal);
  return a === b || (a.length > 12 && b.startsWith(a)) || (b.length > 12 && a.startsWith(b));
}

/** The text as a closed sentence: no second full stop after "?", "!" or a cut "…". */
export function closed(text: string): string {
  const t = text.trim();
  return /[.!?…]["”’)]?$/.test(t) ? t : `${t}.`;
}
