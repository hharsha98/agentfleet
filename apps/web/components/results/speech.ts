// Text for "Read aloud": markdown turned into what a person would say, and cut
// into short pieces (some browsers stop reading a long text after about fifteen
// seconds, so the page queues one piece after the other). Pure functions.

export function plainForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " Code block skipped. ")
    .replace(/~~~[\s\S]*?~~~/g, " Code block skipped. ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/^\s{0,3}#{1,6}\s+(.*)$/gm, "$1.")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, "")
    .replace(/\|/g, ", ")
    .replace(/[*_`~#]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Pieces of at most `max` characters, cut at the end of a sentence or line when possible. */
export function splitForSpeech(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const line of text.split("\n")) {
    let rest = line.trim();
    while (rest.length > max) {
      const window = rest.slice(0, max);
      const end = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "));
      const at = end > max * 0.4 ? end + 1 : window.lastIndexOf(" ") > 0 ? window.lastIndexOf(" ") : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}
