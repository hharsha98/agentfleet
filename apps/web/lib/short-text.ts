// Short lines made from longer texts, cut where a person would cut them.

// Words a shortened line must not end on ("a snapshot of", "signals and").
const LOOSE_END = /[\s,;:-]+(?:a|an|and|as|at|by|for|from|in|into|its|of|on|or|that|the|their|to|which|with|your)$/i;

/** A custom agent's one line: its first sentence, or the start of it when that is long. */
export function shortPromise(text: string, max = 8): string {
  const sentence = (text ?? "").replace(/\s+/g, " ").trim().split(/(?<=[.?!])\s+/)[0].replace(/[.\s]+$/, "");
  const words = sentence.split(" ").filter(Boolean);
  if (words.length <= max) return sentence;
  // "Sorts bug reports: how bad, where, ..." is whole before its colon.
  const head = sentence.split(/:\s/)[0];
  const headWords = head.split(" ").length;
  if (head !== sentence && headWords >= 3 && headWords <= max) return head;
  let cut = words.slice(0, max).join(" ").replace(/[,;:.\s-]+$/, "");
  while (LOOSE_END.test(cut)) cut = cut.replace(LOOSE_END, "");
  return `${cut}…`;
}
