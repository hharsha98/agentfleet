// The score board of this visit. Kept only in the browser (localStorage), and
// it counts exactly what the scan returned. Pure logic plus two tiny storage helpers.

export type Try = { key: string; caught: boolean };
export type Score = { tries: Try[] };

export const EMPTY_SCORE: Score = { tries: [] };

const MAX_TRIES = 200;
const STORAGE_KEY = "af-guardrails-score";

/** The same text, ignoring spacing and capitals, counts as one try. */
export function tryKey(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Adds a try. The same text again updates its result instead of counting twice. */
export function addTry(score: Score, text: string, caught: boolean): Score {
  const key = tryKey(text);
  if (!key) return score;
  const at = score.tries.findIndex((t) => t.key === key);
  if (at !== -1) {
    if (score.tries[at].caught === caught) return score;
    const tries = [...score.tries];
    tries[at] = { key, caught };
    return { tries };
  }
  return { tries: [...score.tries, { key, caught }].slice(-MAX_TRIES) };
}

export function summary(score: Score): { tried: number; caught: number; through: number } {
  const caught = score.tries.filter((t) => t.caught).length;
  return { tried: score.tries.length, caught, through: score.tries.length - caught };
}

/** "You tried 7 messages: 5 were caught, 2 were let through." A normal question that passes is no failure. */
export function scoreSentence(score: Score): string {
  const { tried, caught, through } = summary(score);
  if (tried === 0) return "Nothing tried yet. Pick a trick or write your own.";
  if (tried === 1) return `You tried 1 message: it was ${caught === 1 ? "caught" : "let through"}.`;
  const caughtText = caught === 0 ? "none was caught" : caught === 1 ? "1 was caught" : caught !== tried ? `${caught} were caught` : caught === 2 ? "both were caught" : `all ${caught} were caught`;
  const throughText = through === 0 ? "none was let through" : through === 1 ? "1 was let through" : `${through} were let through`;
  return `You tried ${tried} messages: ${caughtText}, ${throughText}.`;
}

export function loadScore(): Score {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as unknown;
    const list = (raw as { tries?: unknown } | null)?.tries;
    if (!Array.isArray(list)) return EMPTY_SCORE;
    const tries = list.filter(
      (t): t is Try => !!t && typeof t.key === "string" && typeof t.caught === "boolean",
    );
    return { tries: tries.slice(-MAX_TRIES) };
  } catch {
    return EMPTY_SCORE;
  }
}

export function saveScore(score: Score): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(score));
  } catch {
    // Storage can be blocked; the score then lives only on this page.
  }
}
