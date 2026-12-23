// Reads one row of a markdown table by its column names. Free models like to
// answer with a table, and a card needs the title of its row, not "Watch".

const SEPARATOR_RE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;

export type TableRow = { heads: string[]; cells: string[] };

/** The cells of a line. A "|" inside **bold** or `code` stays in its cell: models forget to escape it. */
export function cellsOf(line: string): string[] {
  const parts = line.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "").split(/(?<!\\)\|/);
  const odd = (text: string, mark: RegExp) => (text.match(mark)?.length ?? 0) % 2 === 1;
  const out: string[] = [];
  let held: string[] = [];
  for (const part of parts) {
    held.push(part);
    const text = held.join("|");
    if (odd(text, /\*\*/g) || odd(text, /`/g)) continue;
    out.push(text);
    held = [];
  }
  // A mark that never closed: take the cells as they are.
  return [...out, ...held].map((c) => c.replace(/\\\|/g, "|").trim());
}

export function isTableLine(line: string): boolean {
  return /^\s*\|.*\|\s*$/.test(line);
}

/** The table row on line `i` with the names of its columns, or null when the columns do not line up. */
export function tableRowAt(lines: readonly string[], i: number): TableRow | null {
  if (!isTableLine(lines[i] ?? "")) return null;
  let top = i;
  while (top > 0 && isTableLine(lines[top - 1])) top--;
  if (i < top + 2 || !SEPARATOR_RE.test(lines[top + 1])) return null;
  const heads = cellsOf(lines[top]).map((h) => h.replace(/[*`]/g, "").trim());
  const cells = cellsOf(lines[i]);
  return cells.length === heads.length ? { heads, cells } : null;
}

/** The cell under the first column whose name fits. */
export function cellUnder(row: TableRow | null, name: RegExp): string | undefined {
  const at = row ? row.heads.findIndex((h) => name.test(h)) : -1;
  return at < 0 ? undefined : row?.cells[at] || undefined;
}
