// Meeting notes: sample meetings, the request, and reading the answer back as
// decisions, action items (with owner and date) and open questions.

export type Action = { text: string; owner?: string; due?: string };
export type Notes = { decisions: string[]; actions: Action[]; questions: string[] };

const ITEM = /^\s*(?:[-*\u2022]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.*\S)\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$|^\s*\*\*([^*]+?)\*\*:?\s*$/;

function plain(s: string): string {
  return s.replace(/\*\*|__/g, "").replace(/`/g, "").replace(/\s+/g, " ").trim();
}

export function parseAction(raw: string): Action {
  let text = plain(raw);
  const take = (re: RegExp): string | undefined => {
    const m = re.exec(text);
    if (!m) return undefined;
    text = text.replace(m[0], " ");
    return m[1].trim().replace(/[.\s]+$/, "") || undefined;
  };
  const owner = take(/[(\[,;\u2014-]?\s*(?:owner|who)\s*:\s*([^,;)\]]+)/i);
  const due = take(/[(\[,;\u2014-]?\s*(?:due|by|when)\s*:\s*([^,;)\]]+)/i);
  text = text.replace(/\(\s*[,;]?\s*\)|\[\s*\]/g, " ").replace(/\s+([.,;])/g, "$1").replace(/[\s,;\u2014-]+$/, "").replace(/\s+/g, " ").trim();
  while ((text.match(/\)/g) ?? []).length > (text.match(/\(/g) ?? []).length) text = text.replace(/[\s,;]*\)[\s,;]*$/, "").trim();
  return { text, owner, due };
}

export function parseNotes(answer: string): Notes | null {
  const notes: Notes = { decisions: [], actions: [], questions: [] };
  let section: "decisions" | "actions" | "questions" | null = null;
  let fence = false;
  for (const line of answer.split("\n")) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = HEADING.exec(line);
    if (h) {
      const t = plain(h[1] ?? h[2] ?? "").toLowerCase();
      section = /decision|agreed/.test(t) ? "decisions" : /action|to-?do|next step/.test(t) ? "actions" : /question|open/.test(t) ? "questions" : null;
      continue;
    }
    const m = section ? ITEM.exec(line) : null;
    if (!m || !section) continue;
    if (section === "actions") {
      const a = parseAction(m[1]);
      if (a.text) notes.actions.push(a);
    } else {
      const t = plain(m[1]);
      if (t && !/^(none|nothing|n\/a)\b/i.test(t)) notes[section].push(t);
    }
  }
  return notes.decisions.length + notes.actions.length + notes.questions.length > 0 ? notes : null;
}

export function toChecklist(notes: Notes, done: ReadonlySet<number> = new Set()): string {
  const lines: string[] = [];
  notes.actions.forEach((a, i) => {
    const extra = [a.owner ? `owner: ${a.owner}` : "", a.due ? `due: ${a.due}` : ""].filter(Boolean).join(", ");
    lines.push(`- [${done.has(i) ? "x" : " "}] ${a.text}${extra ? ` (${extra})` : ""}`);
  });
  return lines.join("\n");
}

export const NEEDS = ["Decisions", "Action items", "Open questions"] as const;
export type Need = (typeof NEEDS)[number];

export const MAX_NOTES = 8000;

export function composeNotesRequest(meeting: string, needs: readonly Need[]): string {
  const want = NEEDS.filter((n) => needs.includes(n));
  const sections = (want.length ? want : NEEDS).map((n) => {
    if (n === "Decisions") return 'a list under the heading "Decisions"';
    if (n === "Action items") return 'a list under the heading "Action items", one line each, written exactly like this: - [ ] what to do (owner: name, due: date). Leave out owner or due when the notes do not say';
    return 'a list under the heading "Open questions"';
  });
  return [
    "Turn these meeting notes into clear notes. Use only what is in the notes and never invent names or dates.",
    `Give me: ${sections.join("; ")}.`,
    "",
    "~~~",
    meeting.trim().slice(0, MAX_NOTES),
    "~~~",
  ].join("\n");
}

export type SampleMeeting = { id: string; title: string; people: string; text: string };

export const SAMPLE_MEETINGS: SampleMeeting[] = [
  {
    id: "launch",
    title: "Website launch check-in",
    people: "Maya, Tom, Priya",
    text: `Maya: Are we still on for the 14th?
Tom: The checkout page needs one more round of testing. I can finish that by Thursday.
Priya: Then I will write the launch email once Tom confirms. We should agree on the discount first.
Maya: Let's go with 10 percent for the first week. Decided.
Tom: Who tells the support team about the new returns rules?
Maya: Not sure yet. Priya, can you ask Sam?
Priya: Yes, I will ask Sam on Monday.
Maya: One more thing, do we need a cookie banner update before launch? Nobody knows.`,
  },
  {
    id: "garden",
    title: "Neighbourhood garden plan",
    people: "Lena, Ahmed, Jo",
    text: `Lena: We have 12 beds. Ahmed, can you check if the water pipe works?
Ahmed: I will check it this weekend.
Jo: Let's give the first four beds to the school. Everyone agrees?
Lena: Agreed. And we will charge 15 euros per bed per year.
Jo: Someone has to order the soil. I can do it by the 3rd.
Ahmed: What if the council says no to the shed? We have no answer yet.`,
  },
  {
    id: "hiring",
    title: "Hiring chat for a designer",
    people: "Ravi, Clara",
    text: `Ravi: We keep the role open for four more weeks.
Clara: I will update the job post today and share it in two design groups.
Ravi: Good. We decided the portfolio review comes before any call.
Clara: Budget is still unclear, is it 55 or 60 thousand?
Ravi: I will ask finance and tell you by Friday.`,
  },
];

// -- CRM notes: what the meeting-notes agent is told to write ---------------------

export type CrmCard = { title: string; items: string[] };
export type Crm = { cards: CrmCard[] };

const CRM_KEYS: { re: RegExp; title: string }[] = [
  { re: /^(attendees?|participants?|who was there|people|contact)$/i, title: "Who was there" },
  { re: /^company$/i, title: "Company" },
  { re: /^(outcome|decisions?|outcome or decision|decision or outcome)$/i, title: "What was decided" },
  { re: /^(next steps?|action items?|to-?do)$/i, title: "To do" },
  { re: /^objections?( raised)?$/i, title: "Objections" },
  { re: /^competitors?( mentioned)?$/i, title: "Competitors" },
];

const EMPTY = /^(none|nothing|n\/a|not mentioned|no\b[^.]*\b(raised|mentioned|objections?|competitors?))/i;

/** Reads `**Attendee:** ...` bullets or "Next steps" headings. Empty answers ("none") are left out. */
export function parseCrm(answer: string): Crm | null {
  const found = new Map<string, string[]>();
  const add = (title: string, text: string) => {
    const t = plain(text).replace(/[\s.]+$/, "");
    if (!t || EMPTY.test(t)) return;
    const parts = title === "To do" ? t.split(/;\s+/) : [t];
    found.set(title, [...(found.get(title) ?? []), ...parts.map((x) => x.trim()).filter(Boolean)]);
  };
  const keyOf = (label: string) => CRM_KEYS.find((k) => k.re.test(plain(label).replace(/:$/, "")))?.title;
  let current: string | undefined;
  let fence = false;
  for (const line of answer.split("\n")) {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const h = HEADING.exec(line);
    if (h) {
      current = keyOf(h[1] ?? h[2] ?? "");
      continue;
    }
    const m = /^\s*(?:[-*\u2022]\s+)?(?:\*\*|__)([^*_]{2,40}?)(?::\s*(?:\*\*|__)|(?:\*\*|__)\s*:)\s*(.*)$/.exec(line) ?? /^\s*[-*\u2022]\s+([A-Za-z][A-Za-z() ]{2,40}?):\s+(.+)$/.exec(line);
    if (m) {
      const title = keyOf(m[1]);
      if (title) {
        add(title, m[2]);
        current = undefined;
        continue;
      }
    }
    if (current) {
      const item = ITEM.exec(line);
      if (item) add(current, item[1]);
      else if (line.trim() && !line.trim().startsWith(">")) add(current, line);
    }
  }
  const order = ["Who was there", "Company", "What was decided", "To do", "Objections", "Competitors"];
  const cards = order.filter((t) => found.has(t)).map((title) => ({ title, items: found.get(title) ?? [] }));
  // The company belongs with the people.
  const company = cards.find((c) => c.title === "Company");
  const who = cards.find((c) => c.title === "Who was there");
  let out = cards;
  if (company) {
    if (who) who.items.push(`Company: ${company.items.join(", ")}`);
    else company.title = "Who was there";
    out = cards.filter((c) => c !== company || !who);
    if (!who) company.items = [`Company: ${company.items.join(", ")}`];
  }
  return out.length >= 2 ? { cards: out } : null;
}

/** One calm line about the CRM, read from the tool's own result. Never guessed. */
export function crmStatus(steps: readonly { tool?: string; preview?: string; summary?: string }[]): string | undefined {
  const step = [...steps].reverse().find((s) => s.tool === "push_to_crm");
  if (!step) return undefined;
  const text = `${step.preview ?? ""} ${step.summary ?? ""}`;
  if (!text.trim()) return undefined;
  if (/not configured/i.test(text)) return "The CRM is not connected here, so nothing was saved. This is what would have been saved.";
  if (/already in crm/i.test(text)) return "This contact was already in the CRM.";
  if (/upserted/i.test(text)) return "Saved to the CRM.";
  if (/failed|invalid/i.test(text)) return "The CRM did not accept it, so nothing was saved.";
  return undefined;
}
