// Pure helpers for the Knowledge base page. No React, no imports, so they can
// be unit-tested in plain node (see logic.test.ts).

/** Backend limit (apps/api/app/routes/documents.py MAX_UPLOAD_BYTES). */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_EXTENSIONS = [".txt", ".md", ".pdf"] as const;

export type FileKind = "pdf" | "md" | "txt" | "other";

export function fileKind(filename: string): FileKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".md")) return "md";
  if (lower.endsWith(".txt")) return "txt";
  return "other";
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "unknown size";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Plain-words reason a file cannot be uploaded, or null when it is fine. */
export function validateFile(file: { name: string; size: number }): string | null {
  if (fileKind(file.name) === "other") {
    return `${file.name} is not a .txt, .md or .pdf file.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_UPLOAD_BYTES) {
    return `${file.name} is ${fmtBytes(file.size)}. The limit is 5 MB.`;
  }
  return null;
}

/** Relative age like "just now", "5m ago", "3h ago", "2d ago". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "unknown time";
  const mins = Math.floor((now - then) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export type ScoreTone = "close" | "related" | "weak";

/** Plain label for a 0..1 relevance score. The thresholds are for display only. */
export function scoreLabel(score: number): { tone: ScoreTone; label: string } {
  if (score >= 0.7) return { tone: "close", label: "Close match" };
  if (score >= 0.5) return { tone: "related", label: "Related" };
  return { tone: "weak", label: "Weak" };
}

export function scorePercent(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.round(Math.min(1, Math.max(0, score)) * 100);
}

const STOP_WORDS = new Set([
  "the", "and", "for", "are", "was", "were", "what", "which", "who", "whom", "how", "why",
  "when", "where", "does", "did", "can", "could", "should", "would", "with", "that", "this",
  "from", "your", "you", "our", "has", "have", "had", "not", "but", "any", "all", "into",
  "about", "use", "using", "get", "gets", "its", "than", "then", "them", "they", "there",
]);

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
  chunk_index: number;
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
    results.push({
      document_id: typeof r.document_id === "string" ? r.document_id : "",
      filename: typeof r.filename === "string" ? r.filename : "Unknown file",
      chunk_index: typeof r.chunk_index === "number" ? r.chunk_index : 0,
      text: r.text,
      score: typeof r.score === "number" && Number.isFinite(r.score) ? r.score : 0,
    });
  }
  results.sort((a, b) => b.score - a.score);
  const took = typeof data.took_ms === "number" && Number.isFinite(data.took_ms) ? data.took_ms : null;
  return { results, tookMs: took };
}

/** Link to the chat page with the question prefilled for an agent. */
export function askAgentHref(query: string): string {
  const prompt = `Use search_documents to answer: ${query.trim()}`;
  return `/chat?agent=deep-research&prompt=${encodeURIComponent(prompt)}`;
}

/** Friendly message for a failed request. `status` is null for a network error. */
export function requestErrorMessage(status: number | null, detail?: unknown): string {
  if (status === 429) return "The server is busy. Try again in a minute.";
  if (status === null) return "We could not reach the server. Check your connection and try again.";
  if (status === 401 || status === 403) return "Your sign-in has expired. Reload the page and sign in again.";
  if (typeof detail === "string" && detail.length > 0 && status < 500) return detail;
  return "Something went wrong on our side. Please try again.";
}
