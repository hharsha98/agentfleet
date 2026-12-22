// Which blocks of an answer a lens above the text already shows. Each one
// is left out of the text; the first of a kind leaves one short line behind,
// so a sentence like "Here is the query:" does not end in nothing.

import { readFences } from "./fences";

export type Shown = {
  /** How many mermaid drawings the lens draws. */
  diagrams?: number;
  charts?: boolean;
  queries?: boolean;
  /** Lists that stand complete in a card, by the line they start on. */
  lists?: ReadonlyMap<number, string>;
};

function kindOf(lang: string): "drawing" | "chart" | "query" | null {
  const l = lang.toLowerCase();
  if (l === "mermaid") return "drawing";
  if (l === "vega-lite" || l === "vegalite") return "chart";
  if (l === "sql") return "query";
  return null;
}

/** Line of the block (from 1) to the words shown there; "" shows nothing. */
export function blocksShownAbove(text: string, shown?: Shown): Map<number, string> {
  const out = new Map<number, string>(shown?.lists);
  if (!shown) return out;
  // Only a finished block counts: the drawing above reads closed blocks only.
  const blocks: { line: number; kind: "drawing" | "chart" | "query" }[] = [];
  for (const f of readFences(text)) {
    const kind = kindOf(f.lang);
    if (kind && f.closed) blocks.push({ line: f.line, kind });
  }

  let drawings = 0;
  const data = blocks.filter((b) => (b.kind === "chart" && shown.charts) || (b.kind === "query" && shown.queries));
  const both = data.some((b) => b.kind === "chart") && data.some((b) => b.kind === "query");
  for (const b of blocks) {
    if (b.kind === "drawing") {
      if (drawings < (shown.diagrams ?? 0)) out.set(b.line, "The drawing is");
      drawings += 1;
    }
  }
  data.forEach((b, i) => {
    out.set(b.line, i > 0 ? "" : both ? "The chart and its query are" : `The ${b.kind} is`);
  });
  return out;
}
