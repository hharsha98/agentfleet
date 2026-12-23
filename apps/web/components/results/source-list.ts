// Research answers end with a list of sources. When the page already shows
// those sources as cards above the text, the list says everything twice, so it
// is left out of the text. "Copy" and "Download" still carry the full answer.

import { urlKey, urlKeysIn } from "./source-match";

const TITLE = /^(sources?|references?|citations?|links|bibliography|source list|sources used|quellen)\s*:?$/i;

/** "## Sources", "**Sources**", "Sources:" and their level; null for any other line. */
function headingOf(line: string): { level: number; text: string } | null {
  const t = line.trim();
  const hash = /^(#{1,6})\s+(.*?)\s*#*$/.exec(t);
  if (hash) return { level: hash[1].length, text: hash[2].replace(/[*_]/g, "").trim() };
  const bold = /^(\*\*|__)(.+?)\1:?$/.exec(t);
  if (bold) return { level: 7, text: bold[2].trim() };
  return /^[A-Za-z][A-Za-z ]{3,20}:$/.test(t) ? { level: 8, text: t } : null;
}

/**
 * The answer without its closing list of sources. Nothing is cut unless every
 * line of that list links to a source in `known` (the cards) and the list is
 * the last thing in the answer.
 */
export function withoutSourceList(answer: string, known: readonly string[]): string {
  const keys = new Set(known.map(urlKey));
  const lines = answer.replace(/\s+$/, "").split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const h = headingOf(lines[i]);
    if (!h) continue;
    if (!TITLE.test(h.text)) return answer;
    const rows = lines.slice(i + 1).filter((l) => l.trim());
    const allShown = rows.length > 0 && rows.every((l) => {
      const found = [...urlKeysIn(l)];
      return found.length > 0 && found.every((k) => keys.has(k));
    });
    if (!allShown) return answer;
    return lines.slice(0, i).join("\n").replace(/\s*(\n\s*(-{3,}|\*{3,}|_{3,})\s*)*$/, "");
  }
  return answer;
}
