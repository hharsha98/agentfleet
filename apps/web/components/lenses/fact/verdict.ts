// Reads the fact checker's answer: the one `Verdict:` line the request asks
// for, and the two lists of evidence. No line, no verdict: we never guess one.

import { splitLead, type Item } from "../architect/answer-parts";

export const VERDICTS = ["False", "Misleading", "Not proven", "Mostly true", "True"] as const;
export type Verdict = (typeof VERDICTS)[number];

function toVerdict(word: string): Verdict | null {
  const w = word.toLowerCase().replace(/\s+/g, " ").trim();
  if (w === "true") return "True";
  if (w === "false") return "False";
  if (w === "mostly true") return "Mostly true";
  if (w === "misleading") return "Misleading";
  if (/^(unverifiable|unproven|not proven|unverified|cannot be verified|can't be verified|could not be verified)$/.test(w)) return "Not proven";
  return null;
}

const WORD = "mostly true|true|false|misleading|unverifiable|unverified|unproven|not proven|cannot be verified|can't be verified|could not be verified";

/**
 * The verdict, only when it is really written: a `Verdict:` line, a first line
 * that is just the verdict word (the agent's own TRUE / FALSE / UNVERIFIABLE),
 * or "The claim is false" within the first lines. Anything else gives null.
 */
export function parseVerdict(answer: string): { verdict: Verdict; index: number } | null {
  const lines = answer.split("\n").slice(0, 14);
  const strip = (l: string) => l.replace(/^[\s#>*_`-]+|[\s*_`]+$/g, "").trim();
  const make = (v: Verdict | null) => (v ? { verdict: v, index: VERDICTS.indexOf(v) } : null);

  const head = lines.join("\n");
  const labelled = new RegExp(`^\\s*[#>*_\\s]*verdict[*_\\s]*:[*_\\s]*(${WORD})\\b`, "im").exec(head);
  if (labelled) return make(toVerdict(labelled[1]));

  const first = lines.map(strip).find((l) => l.length > 0);
  if (first) {
    const alone = new RegExp(`^(${WORD})[.!:]?$`, "i").exec(first);
    if (alone) return make(toVerdict(alone[1]));
  }

  const early = lines.slice(0, 6).map(strip).join(" ");
  const said = new RegExp(`\\b(?:claim|statement|assertion)\\s+(?:is|was)\\s+(?:(?:largely|essentially)\\s+)?(${WORD})\\b`, "i").exec(early);
  if (said) return make(toVerdict(said[1]));
  return null;
}

const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$|^\s*\*\*([^*]+?)\*\*:?\s*$/;
const ITEM = /^\s*(?:[-*\u2022]|\d+[.)])\s+(.*\S)\s*$/;
const FOR_RE = /\b(speaks? for|supports?|in favou?r|evidence for|pro|for it)\b/i;
const FOUND_RE = /^(evidence|what i found|what it found|findings?|key facts|facts)\b/i;
const AGAINST_RE = /\b(speaks? against|against|contradict\w*|evidence against|con|doubt\w*)\b/i;

function plain(s: string): string {
  return s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*|__/g, "").replace(/`/g, "").replace(/\s+/g, " ").trim();
}

export function parseEvidence(answer: string): { forIt: Item[]; against: Item[]; found: Item[] } {
  const out = { forIt: [] as Item[], against: [] as Item[], found: [] as Item[] };
  let target: Item[] | null = null;
  let fence = false;
  for (const line of answer.split("\n")) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = HEADING.exec(line);
    if (h) {
      const title = plain(h[1] ?? h[2] ?? "");
      // "against" is checked first so "What speaks against it" is not read as "for it".
      target = AGAINST_RE.test(title) ? out.against : FOR_RE.test(title) ? out.forIt : FOUND_RE.test(title) ? out.found : null;
      continue;
    }
    const item = target ? ITEM.exec(line) : null;
    if (item && target && target.length < 6) {
      const parsed = splitLead(item[1]);
      const text = plain(parsed.text);
      if (text) target.push({ lead: parsed.lead ? plain(parsed.lead) : parsed.lead, text: text.slice(0, 260) });
    }
  }
  return out;
}

// -- The bench ---------------------------------------------------------------

export const EXAMPLE_CLAIMS = [
  "The Great Wall of China can be seen from space",
  "We only use 10 percent of our brains",
  "Lightning never strikes the same place twice",
  "Goldfish only remember things for three seconds",
  "Strawberries are berries, but bananas are not",
  "Electric cars lose most of their range every winter",
] as const;

export function composeClaimRequest(claim: string): string {
  const c = claim.trim() || EXAMPLE_CLAIMS[0];
  return [
    `Fact-check this claim: "${c}"`,
    "",
    "Start your answer with one line exactly like this, picking one word group: Verdict: True, Mostly true, Misleading, False or Not proven.",
    "Then explain in a few plain sentences. Add a list under the heading \"What speaks for it\" and a list under the heading \"What speaks against it\". Cite your sources with links.",
  ].join("\n");
}
