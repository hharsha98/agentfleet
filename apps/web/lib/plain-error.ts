// Server messages about the AI model carry a short technical note in brackets,
// "(RateLimitError, HTTP 429)", because the code that sorts failures reads it.
// Visitors do not need it. Pure, no React.

const WHOLE: [RegExp, string][] = [
  [/All (?:\d+ )?free AI models? (?:is|are) busy or out of quota right now \(rate limit\)\./gi, "The free AI models are all busy right now."],
  [/The free AI model is rate limited right now \([^()]*\)\./gi, "The free AI model is busy right now."],
  // "X is having problems (500), so I switched to Y": the code number says nothing to a visitor.
  [/\brate-limited \(\d{3}\)/g, "busy right now"],
  [/\b(busy|retired|not available|blocked by its provider|having problems) \(\d{3}\)/g, "$1"],
];

// Only brackets that name an error class, a status code or a cause the server adds itself.
const NOTE = /\s*\((?:[A-Z]\w*(?:Error|Exception|Timeout|Refused|Reset)\w*)?(?:,\s*)?(?:HTTP \d{3}|timeout|connection error|rate limit)?\)/g;

/** The same message without the technical note. Text without one comes back unchanged. */
export function plainError(text: string): string {
  let out = text;
  for (const [pattern, words] of WHOLE) out = out.replace(pattern, words);
  return out.replace(NOTE, (note) => (/^\s*\(\s*\)$/.test(note) ? note : "")).trim();
}
