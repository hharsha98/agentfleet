// Headings of a markdown answer, for the small table of contents and for the
// anchors the contents link to. Pure text work; headings inside fenced code
// blocks are not headings.

export type Heading = { line: number; level: number; text: string; id: string };

function plain(raw: string): string {
  return raw
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\s+#+\s*$/, "")
    .trim();
}

export function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return base || "section";
}

/** Every `#` to `######` heading, with a unique id and its 1-based line number. */
export function extractHeadings(markdown: string, prefix = ""): Heading[] {
  const out: Heading[] = [];
  const used = new Map<string, number>();
  let fence: string | null = null;
  markdown.split("\n").forEach((line, i) => {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (fence === null) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      return;
    }
    if (fence !== null) return;
    const m = /^\s{0,3}(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!m) return;
    const text = plain(m[2]);
    if (!text) return;
    const slug = slugify(text);
    const n = used.get(slug) ?? 0;
    used.set(slug, n + 1);
    out.push({ line: i + 1, level: m[1].length, text, id: `${prefix}${slug}${n ? `-${n + 1}` : ""}` });
  });
  return out;
}

/** The contents are worth showing from three headings on. */
export const TOC_FROM = 3;

/** Only the headings a reader would jump to: levels 1 to 3. */
export function tocEntries(headings: Heading[]): Heading[] {
  return headings.filter((h) => h.level <= 3);
}
