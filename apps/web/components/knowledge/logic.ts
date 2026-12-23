// Pure helpers for the Documents room. No React, no imports, so they can be
// unit-tested in plain node (see logic.test.ts).

/** Backend limit (apps/api/app/routes/documents.py MAX_UPLOAD_BYTES). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_NOTE_CHARS = 200_000;
export const MAX_TITLE_CHARS = 120;
export const ALLOWED_EXTENSIONS = [".txt", ".md", ".pdf"] as const;

// ---------------------------------------------------------------- file kinds

export type DocKind = "pdf" | "text" | "web" | "note";

export const KIND_LABEL: Record<DocKind, string> = {
  pdf: "PDF",
  text: "Text",
  web: "Web page",
  note: "Note",
};

/** The API's `kind`, or a guess from the file name when an older API omits it. */
export function normalizeKind(kind: unknown, filename: string): DocKind {
  if (kind === "pdf" || kind === "text" || kind === "web" || kind === "note") return kind;
  return filename.toLowerCase().endsWith(".pdf") ? "pdf" : "text";
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "unknown size";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Plain-words reason a file cannot be added, or null when it is fine. */
export function validateFile(file: { name: string; size: number }): string | null {
  const lower = file.name.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return `${file.name} is not a PDF, TXT or MD file, so it was left out.`;
  }
  if (file.size === 0) return `${file.name} is empty, so it was left out.`;
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is larger than 5 MB, so it was left out.`;
  }
  return null;
}

// -------------------------------------------------------------------- words

/** "just now", "3 minutes ago", "2 hours ago", "5 days ago", then a date. */
export function agoText(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "some time ago";
  const mins = Math.floor((now - then) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(then).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const CHARS_PER_PASSAGE = 850; // passages are 1,000 characters, 150 of them shared
const CHARS_PER_MINUTE = 6 * 200; // about 6 letters a word, 200 words a minute

/** "under a minute" or "about 6 minutes to read". PDFs are sized by their passages. */
export function readingTime(chunkCount: number, sizeBytes: number): string {
  const chars = chunkCount > 0 ? chunkCount * CHARS_PER_PASSAGE : sizeBytes;
  const minutes = Math.round(chars / CHARS_PER_MINUTE);
  if (minutes < 1) return "under a minute to read";
  return `about ${minutes} minute${minutes === 1 ? "" : "s"} to read`;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** First `max` characters, cut at a word boundary, with an ellipsis when cut. */
export function shorten(text: string, max = 60): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

export type Block = { kind: "h" | "li" | "p"; level: number; text: string };

/** Headings, list items and paragraphs from simple markdown, for the reader. */
export function parseBlocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", level: 0, text: para.join(" ") });
    para = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    const li = /^(?:[-*]|\d+[.)])\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (h) {
      flush();
      out.push({ kind: "h", level: h[1].length, text: h[2] });
    } else if (li) {
      flush();
      out.push({ kind: "li", level: 0, text: li[1] });
    } else para.push(line);
  }
  flush();
  return out;
}

/** Split a line into plain and **bold** pieces. */
export function boldPieces(text: string): { text: string; bold: boolean }[] {
  const out: { text: string; bold: boolean }[] = [];
  text.split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
    if (!part) return;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) out.push({ text: part.slice(2, -2), bold: true });
    else out.push({ text: part.replace(/`/g, ""), bold: false });
  });
  return out;
}

/** A passage cut from the middle of a sentence starts at its next whole word, marked with "…". */
export function startFragment(text: string): string {
  const t = text.trimStart();
  if (!/^\p{Ll}/u.test(t)) return t;
  const space = t.search(/\s/);
  return space === -1 ? t : `… ${t.slice(space).trimStart()}`;
}

/** A passage cut in the middle of a word ends at its last whole word, marked with "…". */
export function endFragment(text: string): string {
  const t = text.trimEnd();
  if (!/[\p{L}\p{N}]$/u.test(t)) return t;
  const cut = t.search(/\s+\S+$/);
  return cut === -1 ? t : `${t.slice(0, cut)} …`;
}

/** The first `n` words of a passage, for captions and page previews. */
export function firstWords(text: string, n = 12): string {
  const words = text.replace(/[#*_`>]+/g, " ").split(/\s+/).filter(Boolean);
  if (words.length <= n) return words.join(" ");
  return `${words.slice(0, n).join(" ")}…`;
}

/** Document name as people say it: no extension, separators as spaces, versions kept ("2-4" is "2.4"), capital first letter. */
export function displayName(filename: string): string {
  const base = filename.replace(/\.(md|txt|pdf|markdown)$/i, "");
  // A name with spaces was typed by a person: "Fresh-eyes notes" stays as it is.
  if (/\S\s\S/.test(base)) return base.replace(/\s+/g, " ").trim();
  const spaced = base
    .replace(/(?<!\d[-_]?)(\d{1,2})[-_](\d{1,2})(?![-_]?\d)/g, "$1.$2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!spaced) return filename;
  const named = spaced.replace(/\b(faq|hr|it|qa|ai|api|pdf|kpi|gdpr|csv|sql)\b/g, (word, _w, at: number) =>
    // "it" is mostly the word, not the department, unless it starts the name ("it-policy").
    word === "it" && at > 0 ? word : word.toUpperCase(),
  );
  return named.charAt(0).toUpperCase() + named.slice(1);
}

// ------------------------------------------------------------------ library

export type LibDoc = {
  id: string;
  filename: string;
  size_bytes: number;
  status: string;
  created_at: string;
  chunk_count: number;
  kind: DocKind;
};

export type DocGroup = { key: string; name: string; docs: LibDoc[] };

/** Documents with the same file name become one group, newest first. */
export function groupByName(docs: LibDoc[]): DocGroup[] {
  const groups = new Map<string, DocGroup>();
  for (const d of docs) {
    const key = d.filename.trim().toLowerCase();
    const group = groups.get(key);
    if (group) group.docs.push(d);
    else groups.set(key, { key, name: d.filename, docs: [d] });
  }
  const out = [...groups.values()];
  for (const g of out) g.docs.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return out;
}

export type SortMode = "newest" | "name" | "longest";

export function sortGroups(groups: DocGroup[], mode: SortMode): DocGroup[] {
  const list = [...groups];
  if (mode === "name") list.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  else if (mode === "longest") list.sort((a, b) => b.docs[0].chunk_count - a.docs[0].chunk_count);
  else list.sort((a, b) => b.docs[0].created_at.localeCompare(a.docs[0].created_at));
  return list;
}

export function filterGroups(groups: DocGroup[], query: string): DocGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  return groups.filter((g) => g.name.toLowerCase().includes(q));
}

/** One sentence for the top of the page. */
export function libraryLine(docCount: number, passageCount: number): string {
  if (docCount === 0) return "Nothing here yet. Add something and your agents can read it.";
  const what = `${plural(docCount, "document")}, ${plural(passageCount, "passage")}.`;
  return `${what} Your agents can use all of them.`;
}

/** Heights of the lines in a drawn page preview, 0.3..1 of the width. */
export function previewLines(seed: string, chunkCount: number, rows = 7): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const full = Math.min(rows, Math.max(3, 3 + Math.round(chunkCount / 2)));
  const out: number[] = [];
  for (let i = 0; i < full; i++) {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    const r = ((h >>> 0) % 1000) / 1000;
    out.push(i === full - 1 ? 0.35 + r * 0.25 : 0.62 + r * 0.38);
  }
  return out;
}

// ------------------------------------------------------------------- search

export type ScoreTone = "close" | "related" | "weak";

/** Plain label for a 0..1 relevance score. The thresholds are for display only. */
export function scoreLabel(score: number): { tone: ScoreTone; label: string } {
  if (score >= 0.7) return { tone: "close", label: "Very close" };
  if (score >= 0.5) return { tone: "related", label: "Related" };
  return { tone: "weak", label: "Loosely related" };
}

const STOP_WORDS = new Set([
  "the", "and", "for", "are", "was", "were", "what", "which", "who", "whom", "how", "why",
  "when", "where", "does", "did", "can", "could", "should", "would", "with", "that", "this",
  "from", "your", "you", "our", "has", "have", "had", "not", "but", "any", "all", "into",
  "about", "use", "using", "get", "gets", "its", "than", "then", "them", "they", "there",
]);

const SUFFIXES = ["ing", "es", "ed", "ly", "s", "d"];

/** A word with one simple ending cut, so "descales" and "descaled" meet at "descal". */
function stem(word: string): string {
  for (const end of SUFFIXES) {
    if (word.endsWith(end) && word.length - end.length >= 3) return word.slice(0, -end.length);
  }
  return word;
}

/** Share (0..1) of the question's content words that also appear in the text. */
export function sharedWordShare(query: string, text: string): number {
  const terms = queryTerms(query).map(stem);
  if (terms.length === 0) return 0;
  const words = new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(stem));
  return terms.filter((t) => words.has(t)).length / terms.length;
}

const FITS: { tone: ScoreTone; label: string }[] = [
  { tone: "weak", label: "Loosely related" },
  { tone: "related", label: "Related" },
  { tone: "close", label: "Very close" },
];

/**
 * How well a found passage fits, in three steps (1 to 3). The search score
 * picks the step; when half of the question's words are in the text it goes up
 * one step. Steps, not a percentage: the score is not a measured share.
 */
export function scoreFit(score: number, query: string, text: string): { tone: ScoreTone; label: string; step: number } {
  const base = scoreLabel(score).tone;
  let i = FITS.findIndex((f) => f.tone === base);
  if (i < FITS.length - 1 && sharedWordShare(query, text) >= 0.5) i += 1;
  return { ...FITS[i], step: i + 1 };
}

/** Words from a question worth highlighting: 3+ letters, no filler words. */
export function queryTerms(query: string): string[] {
  const seen = new Set<string>();
  for (const raw of query.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOP_WORDS.has(raw)) continue;
    seen.add(raw);
  }
  return [...seen];
}

export type Segment = { text: string; hit: boolean };

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Split `text` into pieces, marking those that start with a query word (so
 * "refund" also marks "refunded"). Pieces joined together always equal `text`.
 */
export function highlightSegments(text: string, query: string): Segment[] {
  const terms = queryTerms(query);
  if (!text) return [];
  if (terms.length === 0) return [{ text, hit: false }];
  // Longest terms first so "charger" wins over "charge" at the same position.
  const sorted = [...terms].sort((a, b) => b.length - a.length);
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${sorted.map(escapeRegExp).join("|")})[\\p{L}\\p{N}]*`,
    "giu",
  );
  const out: Segment[] = [];
  let cursor = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > cursor) out.push({ text: text.slice(cursor, start), hit: false });
    out.push({ text: m[0], hit: true });
    cursor = start + m[0].length;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), hit: false });
  return out;
}

export type SearchResult = {
  document_id: string;
  filename: string;
  /** Position of the passage in its document, counted from 0. */
  ordinal: number;
  text: string;
  score: number;
};

/** Defensive reader for the /documents/search response. */
export function parseSearchResponse(body: unknown): { results: SearchResult[]; tookMs: number | null } {
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const rawList = Array.isArray(data.results) ? data.results : [];
  const results: SearchResult[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.text !== "string") continue;
    const ordinal =
      typeof r.ordinal === "number" ? r.ordinal : typeof r.chunk_index === "number" ? r.chunk_index : 0;
    results.push({
      document_id: typeof r.document_id === "string" ? r.document_id : "",
      filename: typeof r.filename === "string" ? r.filename : "Unknown file",
      ordinal,
      text: r.text,
      score: typeof r.score === "number" && Number.isFinite(r.score) ? r.score : 0,
    });
  }
  results.sort((a, b) => b.score - a.score);
  const took = typeof data.took_ms === "number" && Number.isFinite(data.took_ms) ? data.took_ms : null;
  return { results, tookMs: took };
}

/** Friendly message for a failed request. `status` is null for a network error. */
export function requestErrorMessage(status: number | null, detail?: unknown): string {
  if (status === 429) return "Lots of people are using this right now. Wait a minute and try again.";
  if (status === null) return "We could not reach the server. Check your connection and try again.";
  if (status === 401 || status === 403) return "Your sign-in has expired. Reload the page and sign in again.";
  if (status === 413) return "That file is too large. The limit is 5 MB.";
  if (typeof detail === "string" && detail.length > 0 && status < 500) return detail;
  return "Something went wrong on our side. Please try again.";
}

// ---------------------------------------------------------- example questions

export type QuestionSource = { filename: string; kind: DocKind };

// Questions that the sample packs answer. Offered only when that file is present.
const SAMPLE_QUESTIONS: { pack: string; file: string; question: string }[] = [
  { pack: "coffee", file: "coffee-shop-handbook-service.md", question: "How long should an espresso shot take?" },
  { pack: "bike", file: "city-bike-rules-riding.md", question: "Where am I allowed to leave a rental bike?" },
  { pack: "holiday", file: "team-holiday-policy-booking.md", question: "How early should I ask for time off?" },
  { pack: "coffee", file: "coffee-shop-handbook-cleaning.md", question: "How often is the milk steamer cleaned?" },
  { pack: "bike", file: "city-bike-rules-fees.md", question: "What happens if I keep a bike too long?" },
  { pack: "holiday", file: "team-holiday-policy-carry-over.md", question: "Can unused holiday days roll over?" },
];

/** Three example questions: from the sample packs when present, else from titles. */
export function exampleQuestions(docs: QuestionSource[]): string[] {
  const names = new Set(docs.map((d) => d.filename.toLowerCase()));
  const out: string[] = [];
  const usedPacks = new Set<string>();
  for (const q of SAMPLE_QUESTIONS) {
    if (out.length >= 3) break;
    if (!names.has(q.file) || usedPacks.has(q.pack)) continue;
    usedPacks.add(q.pack);
    out.push(q.question);
  }
  const seen = new Set<string>();
  for (const d of docs) {
    if (out.length >= 3) break;
    const title = shorten(displayName(d.filename), 32);
    if (seen.has(title)) continue;
    seen.add(title);
    out.push(d.kind === "web" ? `What is the main point of “${title}”?` : `What does “${title}” say?`);
  }
  return out;
}

// ------------------------------------------------------------------ answers

/** The instruction sent to the research agent. It may only use these passages. */
export function buildAnswerPrompt(
  question: string,
  passages: { filename: string; text: string }[],
): string {
  const lines = passages.map((p, i) => `[${i + 1}] From "${p.filename}": ${p.text.replace(/\s+/g, " ").trim()}`);
  // The question comes first: it is what the chat list shows as the name of this chat.
  return [
    question.trim(),
    "",
    "Answer this question using ONLY the numbered passages below. Put the number of the passage in square brackets after every fact, like [1] or [2]. If the passages do not contain the answer, say so plainly and do not guess. Do not search the web and do not use any other tool. Keep it short and friendly.",
    "",
    "Passages:",
    ...lines,
  ].join("\n");
}

export type AnswerPiece = { kind: "text"; text: string } | { kind: "cite"; n: number };

/** Split an answer into text and [1] style marks (only marks up to `max`). */
export function splitCitations(text: string, max: number): AnswerPiece[] {
  const out: AnswerPiece[] = [];
  const re = /\[(\d{1,2})\]/g;
  let cursor = 0;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1]);
    const start = m.index ?? 0;
    if (n < 1 || n > max) continue;
    if (start > cursor) out.push({ kind: "text", text: text.slice(cursor, start) });
    out.push({ kind: "cite", n });
    cursor = start + m[0].length;
  }
  if (cursor < text.length) out.push({ kind: "text", text: text.slice(cursor) });
  return out;
}

/** Plain words for a failed answer. */
export function answerErrorMessage(status: number | null): string {
  if (status === 429) return "The answer writer is busy right now. The passages above are still yours. Try again in a minute.";
  if (status === null) return "We could not reach the server. Check your connection and try again.";
  if (status === 401 || status === 403) return "Your sign-in has expired. Reload the page and sign in again.";
  return "The answer writer could not finish. The passages above are still yours, and you can try again.";
}
