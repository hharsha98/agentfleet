// Pulls the "risks" and "build first" lists out of an architect's answer so the
// lens can show them as two clear cards. If the answer has no such lists,
// nothing is returned and nothing is shown: we never invent content.

import { extractMermaidBlocks } from "@/components/lenses/diagram/parse-mermaid";
import { cutText } from "@/lib/text-cut";

export type Item = { lead?: string; text: string };
type Card = "risks" | "buildFirst";
/** A list that stands complete in a card, so the text below may leave it out. Lines count from 1. */
type WholeList = { line: number; card: Card; /** The plain line that opened it, "The main risks are:". */ openedBy?: number };
export type ArchitectParts = { risks: Item[]; buildFirst: Item[]; complete: WholeList[] };

const HEADING_RE = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
// The first group is the marker of a list item ("3.", "-"), if there is one.
const BOLD_LINE_RE = /^(\s*(?:[-*\u2022]|\d+[.)])\s+)?\s*\*\*([^*]+?)\*\*:?\s*$/;
const COLON_LINE_RE = /^(\s*(?:[-*\u2022]|\d+[.)])\s+)?\s*([^\s:][^:]{2,100}):\s*$/;
const ITEM_RE = /^(\s*)([-*\u2022]|\d+[.)])\s+(.*\S)\s*$/;

const RISK_RE = /\brisks?\b/i;
const BUILD_RE = /\b(build(?:\s+\w+){0,2}\s+first|what to build|first steps?|build order|roadmap|next steps?|start with)\b/i;
// A plain line that ends in a colon is a weaker sign than a heading, so it has to say more.
const RISK_LINE_RE = /\b(main|biggest|key|top|major|two|three|four|five)\b.*\brisks?\b|\brisks?\s+are\b|^risks?$/i;
const BUILD_LINE_RE = /\b(build(?:\s+\w+){0,2}\s+first|what to build|first steps?|build order)\b/i;

const MAX_ITEMS = 8;
const MAX_TEXT = 400;

function plain(s: string): string {
  return s
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** "**Cost spike:** the model bill grows" becomes a lead and the rest. */
export function splitLead(raw: string): Item {
  const bold = /^\*\*(.+?)\*\*[\s:.\u2013-]*(.*)$/.exec(raw.trim());
  if (bold && bold[1].length <= 60) {
    const rest = plain(bold[2]);
    return rest ? { lead: plain(bold[1]).replace(/[:.]$/, ""), text: rest } : { text: plain(bold[1]).replace(/:$/, "") };
  }
  return { text: plain(raw) };
}

type RawItem = { text: string; list: number };

function cardFor(title: string, risk: RegExp, build: RegExp): Card | null {
  if (risk.test(title)) return "risks";
  return build.test(title) ? "buildFirst" : null;
}

const numberOf = (marker: string | undefined) => (marker && /\d/.test(marker) ? parseInt(marker.trim(), 10) : null);

export function parseArchitectAnswer(markdown: string): ArchitectParts {
  const found: Record<Card, RawItem[]> = { risks: [], buildFirst: [] };
  /** Lists with something a card cannot show, so the text has to keep them. */
  const partly = new Set<number>();
  const openedBy = new Map<number, number>();
  let target: Card | null = null;
  /** The number of the plain line that opened the card (0 for none): it counts for the one list right below it. */
  let plainLine = 0;
  /** "3. The three main risks": the next point of that outer list ends it. */
  let outer: number | null = null;
  let list: { line: number; numbered: boolean; indent: number } | null = null;
  let item: RawItem | null = null;
  let inFence = false;
  let afterBlank = false;

  const open = (card: Card | null, marker?: string, byPlainLine = 0) => {
    target = card;
    plainLine = byPlainLine;
    outer = numberOf(marker);
    list = null;
    item = null;
  };

  markdown.split("\n").forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      if (list) partly.add(list.line);
      return;
    }
    if (inFence) return;
    if (!line.trim()) {
      afterBlank = true;
      return;
    }
    const wasBlank = afterBlank;
    afterBlank = false;

    const heading = HEADING_RE.exec(line);
    if (heading) return open(cardFor(plain(heading[1]), RISK_RE, BUILD_RE));
    const bold = BOLD_LINE_RE.exec(line);
    if (bold) {
      const card = cardFor(plain(bold[2]), RISK_RE, BUILD_RE);
      // "1. **Cost spike**" under an open title is a point of the list, not a new title.
      if ((card && card !== target) || !bold[1] || !target) return open(card, bold[1]);
    }
    const colon = bold ? null : COLON_LINE_RE.exec(line);
    if (colon) {
      const card = cardFor(plain(colon[2]), RISK_LINE_RE, BUILD_LINE_RE);
      if (card && card !== target) return open(card, colon[1], i + 1);
    }
    if (!target) return;

    const point = ITEM_RE.exec(line);
    if (point) {
      const [, indent, marker, text] = point;
      const n = numberOf(marker);
      if (outer !== null && n === outer + 1) return open(null);
      if (!list || (indent.length <= list.indent && (n !== null) !== list.numbered)) {
        list = { line: i + 1, numbered: n !== null, indent: indent.length };
        if (plainLine && outer === null) openedBy.set(list.line, plainLine);
      }
      item = { text, list: list.line };
      if (found[target].length < MAX_ITEMS) found[target].push(item);
      else partly.add(list.line);
      return;
    }
    // Right under a point, or indented: this still belongs to it.
    if (item && (!wasBlank || /^\s{2,}/.test(line))) {
      item.text += ` ${line.trim()}`;
      if (/^\s*[|>]/.test(line)) partly.add(item.list);
      return;
    }
    list = null;
    item = null;
    if (plainLine) target = null;
  });

  const toItems = (raw: RawItem[]): Item[] =>
    raw.map((r) => {
      const { lead, text } = splitLead(r.text);
      const whole = text.replace(/[,;]$/, "");
      if (whole.length <= MAX_TEXT) return { lead, text: whole };
      partly.add(r.list);
      return { lead, text: `${cutText(whole, MAX_TEXT).replace(/\s+\S*$/, "")} \u2026` };
    });
  const risks = toItems(found.risks);
  const buildFirst = toItems(found.buildFirst);
  const complete = (["risks", "buildFirst"] as const).flatMap((card) =>
    [...new Set(found[card].map((r) => r.list))]
      .filter((line) => !partly.has(line))
      .map((line) => (openedBy.has(line) ? { line, card, openedBy: openedBy.get(line) } : { line, card })),
  );
  return { risks, buildFirst, complete };
}

const WHERE_IT_IS: Record<Card, string> = { risks: "The main risks are", buildFirst: "What to build first is" };

/** Lists the page can leave out of the text, because a card above shows every word of them: line, and what stands there instead ("" for nothing). */
export function listsInCards(answer: string): Map<number, string> {
  const out = new Map<number, string>();
  // Without a drawing the lens shows nothing, so nothing is above.
  if (extractMermaidBlocks(answer).length === 0) return out;
  for (const { line, card, openedBy } of parseArchitectAnswer(answer).complete) {
    if (openedBy) out.set(openedBy, "");
    out.set(line, WHERE_IT_IS[card]);
  }
  return out;
}
