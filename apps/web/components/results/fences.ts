// One reader for fenced code blocks. The drawing in the text, the drawing above
// the text and the "shown above" note all use it, so they always agree about
// which block exists and whether it is finished (closed) yet.

export type Fence = {
  /** Line of the opening fence, counted from 1. */
  line: number;
  /** The language word after the fence, as written ("" when there is none). */
  lang: string;
  /** The text between the fences. */
  body: string;
  /** False while the closing fence has not arrived (a stopped or streaming answer). */
  closed: boolean;
  /** The last line that belongs to the block (its closing fence, or the last line so far). */
  end: number;
};

// After backticks the line may not hold another one: ```code``` on one line is inline code.
const OPEN = /^[ \t]*(`{3,}(?!.*`)|~{3,})[ \t]*([\w+#.-]*)/;
const CLOSE = /^[ \t]*(`{3,}|~{3,})[ \t]*$/;

/** Every fenced block of a markdown text, in order. A fence inside another block is not a block. */
export function readFences(text: string): Fence[] {
  const out: Fence[] = [];
  let open: { marker: string; fence: Fence; lines: string[] } | null = null;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (open) {
      open.fence.end = i + 1;
      const close = CLOSE.exec(raw);
      if (close && close[1][0] === open.marker[0] && close[1].length >= open.marker.length) {
        open.fence.closed = true;
        open = null;
      } else {
        open.lines.push(raw);
        // An unclosed block keeps what arrived so far.
        open.fence.body = open.lines.join("\n");
      }
      continue;
    }
    const m = OPEN.exec(raw);
    if (!m) continue;
    const fence: Fence = { line: i + 1, lang: m[2], body: "", closed: false, end: i + 1 };
    out.push(fence);
    open = { marker: m[1], fence, lines: [] };
  }
  return out;
}
