// Pulls the "risks" and "build first" lists out of an architect's answer so the
// lens can show them as two clear cards. If the answer has no such sections,
// nothing is returned and nothing is shown: we never invent content.

export type Item = { lead?: string; text: string };
export type ArchitectParts = { risks: Item[]; buildFirst: Item[] };

const HEADING_RE = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/;
const BOLD_LINE_RE = /^\s*(?:\d+[.)]\s*)?\*\*([^*]+?)\*\*:?\s*$/;
const ITEM_RE = /^\s*(?:[-*\u2022]|\d+[.)])\s+(.*\S)\s*$/;

const RISK_RE = /\brisks?\b/i;
const BUILD_RE = /\b(build(?:\s+\w+){0,2}\s+first|what to build|first steps?|build order|roadmap|next steps?|start with)\b/i;

function plain(s: string): string {
  return s
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** "**Cost spike:** the model bill grows" becomes a lead and the rest. */
export function splitLead(raw: string): Item {
  const bold = /^\*\*(.+?)\*\*[\s:.\u2013-]*(.*)$/.exec(raw.trim());
  if (bold && bold[1].length <= 60) {
    const rest = plain(bold[2]);
    return rest ? { lead: plain(bold[1]).replace(/[:.]$/, ""), text: rest } : { text: plain(bold[1]) };
  }
  return { text: plain(raw) };
}

export function parseArchitectAnswer(markdown: string): ArchitectParts {
  const lines = markdown.split("\n");
  const out: ArchitectParts = { risks: [], buildFirst: [] };
  let target: Item[] | null = null;
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const heading = HEADING_RE.exec(line) ?? BOLD_LINE_RE.exec(line);
    if (heading) {
      const title = plain(heading[1]);
      if (RISK_RE.test(title)) target = out.risks;
      else if (BUILD_RE.test(title)) target = out.buildFirst;
      else target = null;
      continue;
    }
    if (!target) continue;
    const item = ITEM_RE.exec(line);
    if (item && target.length < 8) {
      const parsed = splitLead(item[1]);
      if (parsed.text) target.push({ lead: parsed.lead, text: parsed.text.slice(0, 220) });
    }
  }
  return out;
}
