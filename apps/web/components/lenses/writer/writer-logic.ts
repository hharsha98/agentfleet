// Writers: the formats to pick from, the tone pad (two sliders in one square),
// the request text, and reading the finished piece back (word count, reading
// time, the subject line of an email).

export type Tone = { playful: number; detail: number };
export const DEFAULT_TONE: Tone = { playful: 0.35, detail: 0.4 };

export function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

export function toneWords(t: Tone): string {
  const feel = t.playful < 0.25 ? "very serious" : t.playful < 0.45 ? "calm and professional" : t.playful < 0.7 ? "warm and friendly" : "playful and light";
  const size = t.detail < 0.25 ? "very short" : t.detail < 0.5 ? "short" : t.detail < 0.75 ? "medium length" : "detailed";
  return `${feel}, ${size}`;
}

/** A rough target in words, so "Short" and "Detailed" really differ. */
export function targetWords(t: Tone, base: number): number {
  return Math.round((base * (0.5 + 1.5 * clamp01(t.detail))) / 10) * 10;
}

export type WriterFormat = { id: string; label: string; text: string; base: number; icon: "mail" | "chat" | "scroll-text" | "file-text" | "mic" | "sparkle" };

export const FORMATS: Record<string, WriterFormat[]> = {
  "creative-writer": [
    { id: "post", label: "Social post", text: "a social media post", base: 110, icon: "chat" },
    { id: "story", label: "Short story", text: "a short story", base: 300, icon: "scroll-text" },
    { id: "speech", label: "Toast or speech", text: "a short speech to read aloud", base: 200, icon: "mic" },
    { id: "slogans", label: "Slogans", text: "a list of slogans", base: 60, icon: "sparkle" },
  ],
  outreach: [
    { id: "intro", label: "First hello", text: "a first email to someone I have not met", base: 110, icon: "mail" },
    { id: "follow", label: "Follow-up", text: "a polite follow-up email after no reply", base: 80, icon: "mail" },
    { id: "thanks", label: "Thank you", text: "a thank-you email after a meeting", base: 90, icon: "mail" },
    { id: "ask", label: "Ask for help", text: "an email asking for a small favour", base: 120, icon: "mail" },
  ],
};

export type WriterState = { format: string; tone: Tone; topic: string };

export const DEFAULT_TOPICS: Record<string, string> = {
  "creative-writer": "Our small bakery is opening a second shop next month",
  outreach: "I would like to show a clinic how an AI tool could cut their paperwork",
};

export function defaultWriterState(slug: string): WriterState {
  return { format: (FORMATS[slug] ?? FORMATS["creative-writer"])[0].id, tone: DEFAULT_TONE, topic: DEFAULT_TOPICS[slug] ?? DEFAULT_TOPICS["creative-writer"] };
}

export function composeWriterRequest(slug: string, s: WriterState): string {
  const formats = FORMATS[slug] ?? FORMATS["creative-writer"];
  const format = formats.find((f) => f.id === s.format) ?? formats[0];
  const topic = s.topic.trim() || DEFAULT_TOPICS[slug] || DEFAULT_TOPICS["creative-writer"];
  const words = targetWords(s.tone, format.base);
  const lines = [`Write ${format.text} about this: ${topic}`, `Tone: ${toneWords(s.tone)}. Aim for about ${words} words.`];
  if (slug === "outreach") lines.push("Start with one line written as Subject: followed by the subject, then a blank line, then the email itself. Do not invent facts about the person.");
  else lines.push("Give only the finished piece, with no introduction and no notes after it.");
  return lines.join("\n");
}

// -- Reading the result ---------------------------------------------------------

export function wordCount(text: string): number {
  const t = text.replace(/[#*_`>|-]+/g, " ").trim();
  return t ? t.split(/\s+/).length : 0;
}

export function readingTime(words: number): string {
  if (words < 1) return "";
  const minutes = words / 200;
  return minutes < 1 ? "Under a minute to read" : `About ${Math.round(minutes)} ${Math.round(minutes) === 1 ? "minute" : "minutes"} to read`;
}

const SUBJECT = /^[\s>*_#-]*subject[*_\s]*:[*_\s]*(.+?)[*_\s]*$/i;
const CLOSING = /^(?:[*_\s-]*)(best regards|kind regards|warm regards|regards|best wishes|best|sincerely|yours sincerely|yours truly|cheers|thanks|thank you|many thanks|all the best)\b/i;
const BREAK = /^\s{0,3}#{1,6}\s+\S|^\s*\*\*[^*]{2,60}\*\*:?\s*$|^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const NOTES_WORDS = /based on|facts i used|personali[sz]ation|sources?|notes|research|why this|what i used|references?/i;

/**
 * Finds "Subject: ..." in the first lines (a heading or a sentence may come
 * first), takes the email from there, and splits off a notes part that follows
 * the signature (a heading, a bold line or a rule). When it cannot tell where
 * the email ends, everything stays in the email, so no text is ever lost.
 */
export function splitEmail(answer: string): { subject: string; body: string; notes?: string } | null {
  const lines = answer.split("\n");
  const at = lines.slice(0, 8).findIndex((l) => SUBJECT.test(l));
  if (at < 0) return null;
  const subject = (SUBJECT.exec(lines[at])?.[1] ?? "").replace(/\*\*|__/g, "").trim();
  const rest = lines.slice(at + 1);
  let cut = -1;
  let closed = false;
  for (let i = 0; i < rest.length; i++) {
    const l = rest[i];
    if (CLOSING.test(l.trim())) closed = true;
    if (!BREAK.test(l)) continue;
    const text = l.replace(/^[\s#*_]+|[\s*_:]+$/g, "");
    if (closed || NOTES_WORDS.test(text)) {
      cut = i;
      break;
    }
  }
  const bodyLines = cut >= 0 ? rest.slice(0, cut) : rest;
  const body = bodyLines.join("\n").trim();
  if (!subject || !body) return null;
  if (cut < 0) return { subject, body };
  let noteLines = rest.slice(cut);
  while (noteLines.length && (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(noteLines[0]) || !noteLines[0].trim())) noteLines = noteLines.slice(1);
  // The notes get our own title, so their own heading line is dropped.
  if (noteLines.length && /^\s{0,3}#{1,6}\s|^\s*\*\*[^*]+\*\*:?\s*$/.test(noteLines[0])) noteLines = noteLines.slice(1);
  const notes = noteLines.join("\n").trim();
  return notes ? { subject, body, notes } : { subject, body };
}

/** What the writing page shows for an answer, or null when it is too short to draw (the plain text stays then). One check for the page and for `coversAnswer`. */
export function paperPage(answer: string): { email: ReturnType<typeof splitEmail>; body: string; words: number } | null {
  if (!answer.trim()) return null;
  const email = splitEmail(answer);
  const body = email ? email.body : answer;
  const words = wordCount(body);
  return words < 3 ? null : { email, body, words };
}

export const REWRITES = [
  { label: "Shorter", text: "Make it shorter. Keep the main point and give only the new version." },
  { label: "Warmer", text: "Make it warmer and more personal. Give only the new version." },
  { label: "More formal", text: "Make it more formal. Give only the new version." },
  { label: "In German", text: "Translate it into natural German. Give only the German version." },
  { label: "Three more ideas", text: "Give me three different ways to write this, each in a different style, numbered 1 to 3." },
] as const;
