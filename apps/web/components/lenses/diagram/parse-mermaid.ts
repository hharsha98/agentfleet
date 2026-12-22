// A small, forgiving reader for Mermaid flowcharts (`flowchart` and `graph`).
// It understands the parts people really write: node shapes, quoted labels,
// the common link styles with and without text, chains, `A & B --> C`,
// subgraphs and comments. Styling lines (classDef, class, style, click,
// linkStyle) are ignored. Anything it cannot read is skipped, never thrown:
// the caller shows the plain code block when it returns no diagram.

import { readFences } from "@/components/results/fences";

export type Direction = "TB" | "BT" | "LR" | "RL";
export type Shape =
  | "rect"
  | "round"
  | "stadium"
  | "cylinder"
  | "circle"
  | "diamond"
  | "subroutine"
  | "flag"
  | "hexagon";
export type EdgeStyle = "solid" | "dotted" | "thick";

export type DiagramNode = {
  id: string;
  label: string;
  shape: Shape;
  /** The innermost subgraph this node was first written in. */
  group?: string;
};

export type DiagramEdge = {
  id: string;
  from: string;
  to: string;
  label?: string;
  style: EdgeStyle;
  arrow: boolean;
};

export type DiagramGroup = {
  id: string;
  label: string;
  parent?: string;
};

export type ParsedDiagram = {
  direction: Direction;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  groups: DiagramGroup[];
  /** Lines that were not understood and left out. */
  skipped: number;
};

export type ParseResult =
  | { ok: true; diagram: ParsedDiagram }
  | { ok: false; reason: "empty" | "unsupported" | "too-big"; kind?: string };

const MAX_NODES = 120;

const OTHER_KINDS = new Set([
  "sequencediagram",
  "classdiagram",
  "statediagram",
  "statediagram-v2",
  "erdiagram",
  "gantt",
  "pie",
  "journey",
  "mindmap",
  "timeline",
  "gitgraph",
  "quadrantchart",
  "requirementdiagram",
  "c4context",
  "sankey-beta",
  "xychart-beta",
  "block-beta",
  "architecture-beta",
]);

// A line of styling. "Click --> Page" is no styling: there the word names a part.
const IGNORED_START =
  /^(classDef|class|style|click|linkStyle|accTitle|accDescr|direction|title)\b(?!\s*(?:[-=]{2}|-[.>]|\u2192|[[({&]))/i;

// -- Text helpers -----------------------------------------------------------

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/#quot;/g, '"')
    .replace(/#amp;/g, "&");
}

/** Turn a label as written into plain text with real line breaks. */
export function cleanLabel(raw: string): string {
  let s = raw.trim();
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) s = s.slice(1, -1);
  if (s.startsWith("`") && s.endsWith("`") && s.length >= 2) s = s.slice(1, -1);
  s = s.replace(/<br\s*\/?>/gi, "\n").replace(/\\n/g, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeEntities(s);
  s = s
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l, i, all) => l || (i > 0 && i < all.length - 1))
    .join("\n");
  return s.trim();
}

/** `API_gateway` is a name for the computer. People read "API gateway". */
function readableId(id: string): string {
  return id.replace(/_+/g, " ").trim() || id;
}

/** Remove `%%` comments (not inside quotes) from one line. */
function stripComment(line: string): string {
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    if (!inQuote && c === "%" && line[i + 1] === "%") return line.slice(0, i);
  }
  return line;
}

/** Split a line on `;` that is not inside quotes or brackets. */
function splitStatements(line: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let inQuote = false;
  let start = 0;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    if (inQuote) continue;
    if (c === "[" || c === "(" || c === "{") depth++;
    if (c === "]" || c === ")" || c === "}") depth = Math.max(0, depth - 1);
    if (c === ";" && depth === 0) {
      out.push(line.slice(start, i));
      start = i + 1;
    }
  }
  out.push(line.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

// -- Node references --------------------------------------------------------

// Letters of every script, but no dashes and arrows (U+2000 to U+2BFF).
const ID_RE = /^[\w\u00C0-\u1FFF\u2C00-\uFFFF]+(?:-[\w\u00C0-\u1FFF\u2C00-\uFFFF]+)*/;

const OPENERS: { open: string; close: string; shape: Shape }[] = [
  { open: "(((", close: ")))", shape: "circle" },
  { open: "((", close: "))", shape: "circle" },
  { open: "([", close: "])", shape: "stadium" },
  { open: "[(", close: ")]", shape: "cylinder" },
  { open: "[[", close: "]]", shape: "subroutine" },
  { open: "{{", close: "}}", shape: "hexagon" },
  { open: "[/", close: "/]", shape: "rect" },
  { open: "[\\", close: "\\]", shape: "rect" },
  { open: "[/", close: "\\]", shape: "rect" },
  { open: "[\\", close: "/]", shape: "rect" },
  { open: "(", close: ")", shape: "round" },
  { open: "[", close: "]", shape: "rect" },
  { open: "{", close: "}", shape: "diamond" },
  { open: ">", close: "]", shape: "flag" },
];

/** Where a label ends. "Backend (Python)" may hold brackets of its own, so they are counted. */
function closingAt(body: string, close: string): number {
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    if (depth === 0 && body.startsWith(close, i)) return i;
    if ("([{".includes(body[i])) depth++;
    else if (")]}".includes(body[i])) depth = Math.max(0, depth - 1);
  }
  return body.indexOf(close);
}

type NodeRef = { id: string; label?: string; shape?: Shape; end: number };

/** Read `id`, optionally followed by a shape and label, starting at `pos`. */
function readNode(text: string, pos: number): NodeRef | null {
  const rest = text.slice(pos);
  const idMatch = ID_RE.exec(rest);
  if (!idMatch) return null;
  const id = idMatch[0];
  let end = pos + id.length;
  let label: string | undefined;
  let shape: Shape | undefined;

  const after = text.slice(end);
  for (const o of OPENERS) {
    if (!after.startsWith(o.open)) continue;
    const body = after.slice(o.open.length);
    let closeAt = -1;
    if (body.startsWith('"')) {
      const q = body.indexOf('"', 1);
      if (q >= 0) closeAt = body.indexOf(o.close, q + 1);
    } else {
      closeAt = closingAt(body, o.close);
    }
    if (closeAt < 0) continue;
    label = cleanLabel(body.slice(0, closeAt));
    shape = o.shape;
    end += o.open.length + closeAt + o.close.length;
    break;
  }
  // `A@{ shape: ... }` and `A:::className` carry only styling.
  const trailing = /^(?:@\{[^}]*\}|:::[\w-]+)/.exec(text.slice(end));
  if (trailing) end += trailing[0].length;
  return { id, label, shape, end };
}

// -- Links ------------------------------------------------------------------

type LinkRead = { style: EdgeStyle; arrow: boolean; label?: string; end: number };

// Language models slip: "A -> B", "A --text--> B", "A -->|text|> B". The meaning is clear, so all of them count.
const LINK_WITH_TEXT = /^(?:--|==|-\.)(?![-=.>]|[xo]\s)\s*(.+?)\s*(?:-->|==>|\.->|---|===|\.-)(?!>)/;
const LINK_SIMPLE = /^<?(?:[-\u2013\u2014]+>|=+>|-\.+->|\u2192|--[xo](?=\s)|-{2,}|={3,}|-\.+-|~{3,})/;

/** Read a link (with its text) starting at `pos`, skipping spaces first. */
function readLink(text: string, pos: number): LinkRead | null {
  let p = pos;
  while (text[p] === " ") p++;
  const rest = text.slice(p);

  const withText = LINK_WITH_TEXT.exec(rest);
  if (withText) {
    const op = withText[0];
    const closer = op.slice(op.length - 3);
    const style: EdgeStyle = /^==/.test(op) ? "thick" : /^-\./.test(op) ? "dotted" : "solid";
    return {
      style,
      arrow: closer.endsWith(">"),
      label: cleanLabel(withText[1]),
      end: p + op.length,
    };
  }

  const simple = LINK_SIMPLE.exec(rest);
  if (!simple) return null;
  const op = simple[0];
  if (/^~/.test(op)) return { style: "solid", arrow: false, end: p + op.length, label: "\u0000invisible" };
  const style: EdgeStyle = /=/.test(op) ? "thick" : /\./.test(op) ? "dotted" : "solid";
  const arrow = /[>xo\u2192]$/.test(op);
  let end = p + op.length;
  let label: string | undefined;
  const pipe = /^\s*\|([^|]*)\|>?/.exec(text.slice(end));
  if (pipe) {
    label = cleanLabel(pipe[1]);
    end += pipe[0].length;
  }
  return { style, arrow, label, end };
}

// -- The reader -------------------------------------------------------------

export function parseMermaid(source: string): ParseResult {
  const lines = source
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(stripComment)
    .map((l) => l.trim())
    .filter(Boolean);

  // Optional front matter (--- ... ---) and %%{init}%% lines are dropped.
  while (lines.length && lines[0] === "---") {
    const close = lines.indexOf("---", 1);
    lines.splice(0, close >= 0 ? close + 1 : 1);
  }
  const head = lines.shift();
  if (!head) return { ok: false, reason: "empty" };
  const headMatch = /^(flowchart|graph)(?:-elk)?\b\s*(TB|TD|BT|LR|RL)?/i.exec(head);
  if (!headMatch) {
    const kind = head.split(/\s+/)[0];
    return { ok: false, reason: "unsupported", kind: OTHER_KINDS.has(kind.toLowerCase()) ? kind : undefined };
  }
  const dirRaw = (headMatch[2] ?? "TB").toUpperCase();
  const direction: Direction = dirRaw === "TD" ? "TB" : (dirRaw as Direction);

  const nodes = new Map<string, DiagramNode>();
  const defined = new Set<string>();
  const edges: DiagramEdge[] = [];
  const groups: DiagramGroup[] = [];
  const stack: string[] = [];
  let skipped = 0;

  const touch = (ref: NodeRef) => {
    let node = nodes.get(ref.id);
    if (!node) {
      node = { id: ref.id, label: readableId(ref.id), shape: "rect", group: stack[stack.length - 1] };
      nodes.set(ref.id, node);
    }
    if (ref.shape) {
      node.shape = ref.shape;
      node.label = ref.label || readableId(ref.id);
      defined.add(ref.id);
    }
  };

  // Rest of the first line may already hold statements after the header.
  const afterHead = head.slice(headMatch[0].length).trim();
  if (afterHead) lines.unshift(afterHead);

  for (const line of lines) {
    for (const stmt of splitStatements(line)) {
      const sub = /^subgraph\s+(.*)$/i.exec(stmt);
      if (sub) {
        const spec = sub[1].trim();
        const bracket = /^([\w\u00C0-\uFFFF-]+)\s*\[(.*)\]$/.exec(spec);
        let id: string;
        let label: string;
        if (bracket) {
          id = bracket[1];
          label = cleanLabel(bracket[2]);
        } else {
          label = cleanLabel(spec);
          id = `sg_${groups.length + 1}`;
          if (/^[\w\u00C0-\uFFFF-]+$/.test(spec)) {
            id = spec;
            label = readableId(spec);
          }
        }
        groups.push({ id, label: label || id, parent: stack[stack.length - 1] });
        stack.push(id);
        continue;
      }
      if (/^end$/i.test(stmt)) {
        stack.pop();
        continue;
      }
      if (IGNORED_START.test(stmt) || stmt.startsWith("%%")) continue;

      // A statement is: nodes (joined by &), a link, nodes, a link, nodes ...
      const chain: { ids: string[]; link?: LinkRead }[] = [];
      let pos = 0;
      let ok = true;
      for (;;) {
        const ids: string[] = [];
        for (;;) {
          while (stmt[pos] === " ") pos++;
          const ref = readNode(stmt, pos);
          if (!ref) {
            ok = false;
            break;
          }
          touch(ref);
          ids.push(ref.id);
          pos = ref.end;
          while (stmt[pos] === " ") pos++;
          if (stmt[pos] === "&") {
            pos++;
            continue;
          }
          break;
        }
        if (!ok) break;
        const link = readLink(stmt, pos);
        chain.push({ ids, link: link ?? undefined });
        if (!link) {
          // "A --> B: text" writes the text of the link behind it.
          const behind = /^\s*:\s*(.+)$/.exec(stmt.slice(pos));
          const last = chain[chain.length - 2]?.link;
          if (behind && last) last.label ??= cleanLabel(behind[1]);
          else if (stmt.slice(pos).trim()) ok = false;
          break;
        }
        pos = link.end;
      }
      if (!ok || chain.length === 0) {
        skipped++;
        // Keep whatever edges could be read before the problem.
      }
      for (let i = 0; i + 1 < chain.length; i++) {
        const link = chain[i].link;
        if (!link || link.label === "\u0000invisible") continue;
        for (const from of chain[i].ids) {
          for (const to of chain[i + 1].ids) {
            edges.push({
              id: `e${edges.length + 1}`,
              from,
              to,
              label: link.label || undefined,
              style: link.style,
              arrow: link.arrow,
            });
          }
        }
      }
    }
  }

  // An edge may point at a whole subgraph. Send it to the group's first member.
  const groupIds = new Set(groups.map((g) => g.id));
  for (const gid of groupIds) {
    const stub = nodes.get(gid);
    if (!stub || defined.has(gid)) continue;
    const member = [...nodes.values()].find((n) => n.group === gid && n.id !== gid);
    nodes.delete(gid);
    for (let i = edges.length - 1; i >= 0; i--) {
      const e = edges[i];
      if (e.from === gid) e.from = member?.id ?? "";
      if (e.to === gid) e.to = member?.id ?? "";
      if (!e.from || !e.to) edges.splice(i, 1);
    }
  }

  if (nodes.size === 0) return { ok: false, reason: "empty" };
  if (nodes.size > MAX_NODES) return { ok: false, reason: "too-big" };

  const used = new Set<string>(nodes.keys());
  return {
    ok: true,
    diagram: {
      direction,
      nodes: [...nodes.values()],
      edges: edges.filter((e) => used.has(e.from) && used.has(e.to)),
      groups: groups.filter((g) => [...nodes.values()].some((n) => insideGroup(n, g.id, groups))),
      skipped,
    },
  };
}

/** True when `node` sits in group `gid` or in a group nested inside it. */
export function insideGroup(node: DiagramNode, gid: string, groups: DiagramGroup[]): boolean {
  let cur = node.group;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    if (cur === gid) return true;
    seen.add(cur);
    cur = groups.find((g) => g.id === cur)?.parent;
  }
  return false;
}

// -- Finding diagrams inside an answer --------------------------------------

/** The text of every closed mermaid block in a markdown answer, in order (the same fence reader as the "shown above" note). */
export function extractMermaidBlocks(markdown: string): string[] {
  const out: string[] = [];
  for (const f of readFences(markdown)) {
    const body = f.body.trim();
    if (f.closed && f.lang.toLowerCase() === "mermaid" && body) out.push(body);
  }
  return out;
}
