// Splits an answer into what the chat shows one below the other: text, drawings,
// charts and files (code or a document). Pure, no React.

import { readFences } from "./fences";

export type MessageFile = { kind: "code" | "document"; lang: string; source: string };

export type Part =
  | { kind: "text"; text: string }
  /** `closed` is false while the block is still being written. */
  | { kind: "drawing" | "chart"; source: string; closed: boolean }
  | { kind: "file"; file: MessageFile; closed: boolean };

/** A block without a language and shorter than this stays inside the text. */
const MIN_LINES = 6;

function partFor(lang: string, source: string, closed: boolean): Part | null {
  const l = lang.toLowerCase();
  if (l === "mermaid") return { kind: "drawing", source, closed };
  if (l === "vega-lite" || l === "vegalite" || l === "chart") return { kind: "chart", source, closed };
  if (l === "markdown" || l === "md") return { kind: "file", file: { kind: "document", lang, source }, closed };
  if (l || source.split("\n").length >= MIN_LINES) return { kind: "file", file: { kind: "code", lang, source }, closed };
  return null;
}

export function messageParts(answer: string): Part[] {
  const lines = answer.split("\n");
  const out: Part[] = [];
  let from = 0; // first line that is not in `out` yet
  const textUntil = (to: number) => {
    const text = lines.slice(from, to).join("\n");
    if (text.trim()) out.push({ kind: "text", text });
  };
  for (const f of readFences(answer)) {
    const part = partFor(f.lang, f.body, f.closed);
    if (!part) continue;
    textUntil(f.line - 1);
    out.push(part);
    from = f.end;
  }
  textUntil(lines.length);
  return out;
}

const KINDS: [names: string[], title: string, ending: string][] = [
  [["python", "py"], "Python code", "py"],
  [["javascript", "js"], "JavaScript code", "js"],
  [["typescript", "ts"], "TypeScript code", "ts"],
  [["jsx", "tsx"], "React code", "tsx"],
  [["sql", "postgresql"], "SQL query", "sql"],
  [["bash", "sh", "shell", "zsh", "console"], "Terminal commands", "sh"],
  [["json"], "JSON data", "json"],
  [["yaml", "yml"], "YAML settings", "yml"],
  [["html"], "Web page code", "html"],
  [["css"], "CSS styles", "css"],
  [["csv"], "Table data", "csv"],
  [["diff", "patch"], "Code changes", "diff"],
  [["mermaid"], "Drawing code", "mmd"],
  [["vega-lite", "vegalite", "chart"], "Chart code", "json"],
  [["markdown", "md"], "Document", "md"],
  [["", "text", "txt", "plaintext"], "Text", "txt"],
];

/** What a file is called on the page, how long it is, and its name when it is saved. */
export function fileWords(file: MessageFile): { title: string; length: string; filename: string } {
  const l = file.lang.toLowerCase();
  const known = KINDS.find(([names]) => names.includes(l));
  const title = known ? known[1] : `${file.lang.charAt(0).toUpperCase()}${file.lang.slice(1)} code`;
  const n = file.source.split("\n").length;
  return {
    title,
    length: n === 1 ? "1 line" : `${n.toLocaleString("en-US")} lines`,
    filename: `${file.kind === "document" ? "document" : "code"}.${known ? known[2] : "txt"}`,
  };
}
