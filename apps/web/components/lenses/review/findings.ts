// Code review logic: compose the request (code with line numbers), read the
// findings back (`- [High] line 12: problem. Fix: ...`), and read the numbered
// code back out of the request so the lens can show it next to the findings.

export type Severity = "High" | "Medium" | "Low";
export const SEVERITIES: readonly Severity[] = ["High", "Medium", "Low"];

export type Finding = {
  severity: Severity;
  /** The agent's own word for it: "Critical", "Major", "High", "Minor"... */
  label: string;
  /** First and last line the finding is about. Missing when the agent gave no line. */
  from?: number;
  to?: number;
  problem: string;
  fix?: string;
};

const BULLET = /^\s*(?:[-*\u2022]|\d+[.)])\s+(.*\S)\s*$/;
const SEV = /^[\s*_]*\[?\s*(critical|high|major|medium|moderate|minor|low)\s*\]?[\s*_]*(?::|\u2013|-)?[\s*_]*/i;
const LINES = /\blines?\s+(\d+)(?:\s*(?:-|\u2013|to|and|,|&)\s*(\d+))?\s*[:\-.]?\s*/i;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$|^\s*\*\*([^*]+?)\*\*:?\s*$/;

function clean(s: string): string {
  return s.replace(/\*\*|__/g, "").replace(/`([^`]+)`/g, "$1").replace(/\s+/g, " ").trim();
}

function severityOf(word: string): Severity {
  const w = word.toLowerCase();
  if (w === "critical" || w === "high") return "High";
  if (w === "major" || w === "medium" || w === "moderate") return "Medium";
  return "Low";
}

const cap = (w: string) => w[0].toUpperCase() + w.slice(1).toLowerCase();

export type Review = { findings: Finding[]; strengths: string[]; suggestions: string[]; summary?: string };

function toFinding(sevWord: string, body: string): Finding | null {
  const ln = LINES.exec(body);
  const a = ln ? Number(ln[1]) : undefined;
  const z = ln && ln[2] ? Number(ln[2]) : a;
  // Only the line reference at the very start is cut out; one later in the text stays as words.
  const text = ln && ln.index <= 2 ? body.slice(ln.index + ln[0].length) : body;
  const [problem, ...fixParts] = text.split(/\bFix\s*:\s*/i);
  const p = clean(problem).replace(/[\s.]+$/, "");
  if (!p) return null;
  return {
    severity: severityOf(sevWord),
    label: cap(sevWord),
    from: a !== undefined && z !== undefined ? Math.min(a, z) : undefined,
    to: a !== undefined && z !== undefined ? Math.max(a, z) : undefined,
    problem: p,
    fix: fixParts.length ? clean(fixParts.join(" ")) || undefined : undefined,
  };
}

/**
 * Reads a review in the shapes the agents write: `- [High] line 12: ...`,
 * `- **Critical:** ...`, `- Major: ...`, or bullets under a "Critical" /
 * "Major" / "Minor" heading. A finding without a line number is still a finding.
 * Strengths, suggestions and the summary are read from their own headings.
 */
export function parseReview(answer: string): Review {
  const out: Review = { findings: [], strengths: [], suggestions: [] };
  let fence = false;
  let section: "summary" | "strengths" | "issues" | "suggestions" | null = null;
  let headingSev: string | null = null;
  const summary: string[] = [];
  for (const line of answer.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = HEADING.exec(line);
    if (h) {
      const t = clean(h[1] ?? h[2] ?? "").toLowerCase();
      const sevHead = /^(critical|high|major|medium|moderate|minor|low)\b/.exec(t);
      headingSev = null;
      if (sevHead) {
        section = "issues";
        headingSev = sevHead[1];
      } else if (/^summary|^overview|^what (this|the change)/.test(t)) section = "summary";
      else if (/^strength|^what is good|^what.s good|^positives?|^good/.test(t)) section = "strengths";
      else if (/^suggestion|^recommendation|^next steps?/.test(t)) section = "suggestions";
      else if (/^issues?|^findings?|^problems?|^concerns?/.test(t)) section = "issues";
      else section = null;
      continue;
    }
    const b = BULLET.exec(line);
    if (!b) {
      if (section === "summary" && line.trim()) summary.push(clean(line));
      continue;
    }
    const sev = SEV.exec(b[1]);
    if (sev && (/[:[\]\-\u2013*]/.test(sev[0]) || /^lines?\s+\d/i.test(b[1].slice(sev[0].length)))) {
      const f = toFinding(sev[1], b[1].slice(sev[0].length));
      if (f) out.findings.push(f);
    } else if (section === "issues" && headingSev) {
      const f = toFinding(headingSev, b[1]);
      if (f) out.findings.push(f);
    } else if (section === "strengths") out.strengths.push(clean(b[1]));
    else if (section === "suggestions") out.suggestions.push(clean(b[1]));
  }
  if (summary.length) out.summary = summary.join(" ").slice(0, 400);
  return out;
}

export function parseFindings(answer: string): Finding[] {
  return parseReview(answer).findings;
}

export function sortFindings(list: readonly Finding[]): Finding[] {
  const order = ["critical", "high", "major", "medium", "moderate", "minor", "low"];
  return list
    .map((f, i) => ({ f, i }))
    .sort(
      (a, b) =>
        SEVERITIES.indexOf(a.f.severity) - SEVERITIES.indexOf(b.f.severity) ||
        order.indexOf(a.f.label.toLowerCase()) - order.indexOf(b.f.label.toLowerCase()) ||
        (a.f.from ?? 1e9) - (b.f.from ?? 1e9) ||
        a.i - b.i,
    )
    .map((x) => x.f);
}

/** Counts in the agent's own words, most serious first: "1 critical, 1 major, 2 minor". */
export function countsText(list: readonly Finding[]): string {
  const sorted = sortFindings(list);
  const labels = [...new Set(sorted.map((f) => f.label))];
  return labels.map((l) => `${sorted.filter((f) => f.label === l).length} ${l.toLowerCase()}`).join(", ");
}

// -- Code and request -----------------------------------------------------------

export const FOCUS = ["Bugs", "Security", "Speed", "Readability"] as const;
export type Focus = (typeof FOCUS)[number];

export const MAX_CODE = 6000;

export function numberLines(code: string): string {
  const lines = code.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const width = String(lines.length).length;
  return lines.map((l, i) => `${String(i + 1).padStart(width, " ")} | ${l}`).join("\n");
}

export function composeReviewRequest(code: string, focus: readonly Focus[], language?: string): string {
  const looks = FOCUS.filter((f) => focus.includes(f));
  return [
    `Review this ${language ? `${language} ` : ""}code.${looks.length ? ` Look for: ${looks.join(", ").toLowerCase()}.` : ""}`,
    "Every line starts with its line number and a bar.",
    "",
    "~~~",
    numberLines(code),
    "~~~",
    "",
    "Reply with a list, one finding per line, written exactly like this: - [High] line 12: what is wrong. Fix: how to fix it.",
    "Use [High], [Medium] or [Low]. Use the line numbers above. After the list, add one sentence that sums up the code. If nothing is wrong, say so.",
  ].join("\n");
}

/** The numbered code inside a request made by `composeReviewRequest`. */
export function codeFromRequest(prompt: string): string[] | null {
  const m = /~~~\n([\s\S]*?)\n~~~/.exec(prompt);
  if (!m) return null;
  const lines: string[] = [];
  for (const raw of m[1].split("\n")) {
    const row = /^\s*(\d+) \| ?(.*)$/.exec(raw);
    if (!row || Number(row[1]) !== lines.length + 1) return null;
    lines.push(row[2]);
  }
  return lines.length ? lines : null;
}

export type Sample = { id: string; title: string; language: string; code: string };

export const SAMPLES: Sample[] = [
  {
    id: "python",
    title: "Find the bug: Python",
    language: "Python",
    code: `def add_item(item, items=[]):
    items.append(item)
    return items

def average(numbers):
    return sum(numbers) / len(numbers)

def load_user(db, user_id):
    query = "SELECT * FROM users WHERE id = " + user_id
    return db.execute(query).fetchone()
`,
  },
  {
    id: "sql",
    title: "Find the bug: SQL",
    language: "SQL",
    code: `SELECT * FROM orders o, customers c
WHERE o.customer_id = c.id
  AND o.created_at > '2025-01-01';

UPDATE accounts SET balance = balance - 50;
UPDATE accounts SET balance = balance + 50 WHERE id = 2;

DELETE FROM orders WHERE status = 'cancelled';
`,
  },
  {
    id: "javascript",
    title: "Find the bug: JavaScript",
    language: "JavaScript",
    code: `async function loadPrices(ids) {
  const prices = [];
  ids.forEach(async (id) => {
    const res = await fetch("/api/price/" + id);
    prices.push(await res.json());
  });
  return prices;
}

function isEmpty(list) {
  if (list == null) return true;
  return list.length = 0;
}
`,
  },
];

/** A finding's line range cut to the code that really exists, or null when none of it does. */
export function clampLines(from: number, to: number, total: number): { from: number; to: number } | null {
  const first = Math.max(1, from);
  const last = Math.min(to, total);
  return first > last ? null : { from: first, to: last };
}
