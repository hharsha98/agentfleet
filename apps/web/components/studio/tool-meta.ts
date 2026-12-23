// Pure helpers for the Studio page: plain-English sentences for tool calls,
// source extraction from tool results and answers, small formatters.
// No React here so the logic stays easy to reason about.

import { namesNothing } from "@/components/results/page-name";
import { toolWords } from "@/lib/studio-presets";
import type { ToolData } from "@/lib/tool-data";

export type ToolKind = "youtube" | "search" | "page" | "docs" | "sql" | "other";

export function toolKind(name: string): ToolKind {
  if (name.startsWith("youtube")) return "youtube";
  if (name === "web_search") return "search";
  if (name === "fetch_url") return "page";
  if (name === "search_documents") return "docs";
  if (name === "sql_query") return "sql";
  return "other";
}

function argString(args: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = args[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function short(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** A human sentence for one tool call, e.g. Searching YouTube for “x”. */
export function describeCall(name: string, args: Record<string, unknown>): string {
  const query = argString(args, ["query", "q", "search", "topic"]);
  switch (name) {
    case "youtube_search":
      return query ? `Searching YouTube for “${short(query, 70)}”` : "Searching YouTube";
    case "youtube_video": {
      const v = argString(args, ["video", "url", "id"]);
      return v ? `Reading the YouTube video ${short(v.replace(/^https?:\/\//, ""), 50)}` : "Reading a YouTube video";
    }
    case "web_search":
      return query ? `Searching the web for “${short(query, 70)}”` : "Searching the web";
    case "fetch_url": {
      const url = argString(args, ["url", "link"]);
      if (!url) return "Reading a web page";
      try {
        const u = new URL(url);
        const path = u.pathname === "/" ? "" : u.pathname;
        return `Reading ${short(`${u.hostname.replace(/^www\./, "")}${path}`, 70)}`;
      } catch {
        return `Reading ${short(url, 70)}`;
      }
    }
    case "search_documents":
      return query ? `Searching your documents for “${short(query, 70)}”` : "Searching your documents";
    case "sql_query":
      return "Running a database query";
    case "send_slack":
      return "Posting a digest to Slack";
    case "push_to_crm":
      return "Filing the notes to the CRM";
    default:
      return `Using ${toolWords(name).toLowerCase()}`;
  }
}

const PAST: [RegExp, string][] = [
  [/^Searching\b/, "Searched"],
  [/^Reading\b/, "Read"],
  [/^Running\b/, "Ran"],
  [/^Posting\b/, "Posted"],
  [/^Filing\b/, "Filed"],
  [/^Using\b/, "Used"],
  [/^Writing\b/, "Wrote"],
];

/** "Searching the web for x" becomes "Searched the web for x" once the step is done. */
export function toPastTense(label: string): string {
  for (const [re, word] of PAST) if (re.test(label)) return label.replace(re, word);
  return label;
}

/** First non-empty line of a tool result, trimmed. */
export function firstLine(text: string | undefined, max = 140): string {
  if (!text) return "";
  const line = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return line ? short(line, max) : "";
}

function uniq(values: string[]): string[] {
  return values.filter((v, i) => v && values.indexOf(v) === i);
}

/** The server's answer when a tool has no key or address set. */
export function isNotConnected(text: string): boolean {
  return /\bnot configured\b/i.test(text);
}

/**
 * One human sentence for a tool's raw output. Previews are cut at 300
 * characters, so the JSON is often truncated: regexes, never JSON.parse.
 * Falls back to the first line (or "Done" when empty).
 */
export function summarizeToolResult(
  name: string | undefined,
  preview: string | undefined,
  data?: ToolData,
): string {
  const text = (preview ?? "").trim();
  // Complete data is exact, so it wins over the cut preview.
  if (data?.kind === "table") {
    const n = data.row_count;
    return `Got ${n} row${n === 1 ? "" : "s"}: ${data.columns.slice(0, 4).join(", ")}`;
  }
  if (name === "web_search" && data?.kind === "links" && data.items.length > 0) {
    const domains = uniq(data.items.map((i) => hostOf(i.url))).slice(0, 3);
    const n = data.items.length;
    return `Found ${n} result${n === 1 ? "" : "s"} from ${domains.join(", ")}`;
  }
  if (name === "web_search" && text.startsWith("[")) {
    const domains = uniq(
      [...text.matchAll(/"url"\s*:\s*"([^"]+)"/g)].map((m) => hostOf(m[1])),
    ).slice(0, 3);
    return domains.length ? `Found results from ${domains.join(", ")}` : "Got search results";
  }
  if (name === "search_documents" && text.startsWith("[")) {
    const docs = uniq([...text.matchAll(/"document"\s*:\s*"([^"]+)"/g)].map((m) => m[1]));
    if (docs.length) {
      const extra = docs.length - 2;
      const shown = docs.slice(0, 2).join(" and ");
      return `Found passages in ${shown}${extra > 0 ? ` +${extra} more` : ""}`;
    }
  }
  if (name === "sql_query" && text.startsWith("{")) {
    const count = /"row_count"\s*:\s*(\d+)/.exec(text);
    const colsBlock = /"columns"\s*:\s*\[([^\]]*)/.exec(text);
    const cols = colsBlock ? [...colsBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]).join(", ") : "";
    const head = count
      ? `Got ${count[1]} row${count[1] === "1" ? "" : "s"}`
      : "Got query results";
    return cols ? `${head}: ${cols}` : head;
  }
  // Tools that need a connection of their own say plainly when there is none here.
  if (name === "send_slack" && text) {
    return isNotConnected(text) ? "Slack is not connected here, so nothing was posted" : "Posted to Slack";
  }
  if (name === "push_to_crm" && text) {
    return isNotConnected(text) ? "The CRM is not connected here, so nothing was saved" : "Saved to the CRM";
  }
  if (name === "fetch_url" && text && !/^(Could not read page|Blocked|Invalid URL)/.test(text)) {
    // A page's first line is often a menu word ("Build"); show its first
    // real sentence instead.
    const sentence = text
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.length >= 40);
    return sentence ? `Read: ${short(sentence, 110)}` : "Read the page";
  }
  return firstLine(text) || "Done";
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "0 s";
  if (ms < 10_000) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

export function relativeTime(iso: string | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const diff = Math.max(0, now - t);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  if (d < 14) return `${d} d ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// -- Sources ---------------------------------------------------------------------

export type Source = {
  url: string;
  domain: string;
  title?: string;
  /** A short passage from the page, when a search result gave one. */
  snippet?: string;
  youtube: boolean;
};

const URL_RE = /https?:\/\/[^\s<>"'`)\]]+/g;
const MD_LINK_RE = /\[([^\]\n]{1,150})\]\((https?:\/\/[^)\s]+)\)/g;

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?]+$/, "");
}

function normKey(url: string): string {
  return url.replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
}

function isYoutube(url: string): boolean {
  const h = hostOf(url);
  return h === "youtu.be" || h.endsWith("youtube.com");
}

function titleFromLine(line: string, url: string): string {
  const rest = line
    .replace(url, "")
    .replace(/^[\s\-*•\d.)#>]+/, "")
    .replace(/[\s\-–—:|([]+$/, "")
    .replace(/\*\*/g, "")
    .trim();
  return rest.length >= 4 && rest.length <= 120 && !/https?:\/\//.test(rest) ? rest : "";
}

/** A link's words as the title of its page, when they are one. */
function titleFromLink(words: string): string | undefined {
  const title = words.replace(/^[\s\-–—•*#>]+/, "").trim();
  return namesNothing(title) ? undefined : title;
}

/** Sources from complete tool results: real titles and snippets, nothing cut off. */
export function sourcesFromData(results: (ToolData | undefined)[]): Source[] {
  const out: Source[] = [];
  for (const data of results) {
    if (!data || (data.kind !== "links" && data.kind !== "videos")) continue;
    for (const item of data.items) {
      out.push({
        url: item.url,
        domain: hostOf(item.url),
        title: item.title && item.title !== item.url ? item.title : undefined,
        snippet: "snippet" in item ? item.snippet : undefined,
        youtube: isYoutube(item.url),
      });
    }
  }
  return out;
}

/** Collect unique source URLs from complete data first, then previews, then the answer. */
export function extractSources(previews: string[], answer: string, known: Source[] = []): Source[] {
  const map = new Map<string, Source>();
  for (const s of known) {
    const key = normKey(s.url);
    if (!map.has(key)) map.set(key, { ...s });
  }
  function add(rawUrl: string, title?: string) {
    const url = cleanUrl(rawUrl);
    if (url.length < 10) return;
    const key = normKey(url);
    const existing = map.get(key);
    if (existing) {
      if (!existing.title && title) existing.title = title;
      return;
    }
    map.set(key, { url, domain: hostOf(url), title: title || undefined, youtube: isYoutube(url) });
  }

  for (const preview of previews) {
    const lines = preview.split("\n");
    lines.forEach((line, i) => {
      for (const m of line.matchAll(URL_RE)) {
        let title = titleFromLine(line, cleanUrl(m[0]));
        if (!title && i > 0 && !/https?:\/\//.test(lines[i - 1])) {
          const prev = lines[i - 1].replace(/^[\s\-*•\d.)#>]+/, "").replace(/\*\*/g, "").trim();
          if (prev.length >= 4 && prev.length <= 120) title = prev;
        }
        add(m[0], title);
      }
    });
  }
  // An address inside a code block (a chart's schema, a line of code) is not a source.
  const prose = answer.replace(/^[ \t]*(```|~~~)[\s\S]*?(?:^[ \t]*\1[ \t]*$|$(?![\s\S]))/gm, "");
  for (const m of prose.matchAll(MD_LINK_RE)) add(m[2], titleFromLink(m[1]));
  // An address that is only the wording of a link is no second source.
  for (const m of prose.replace(MD_LINK_RE, " $2 ").matchAll(URL_RE)) add(m[0]);
  return [...map.values()];
}

/** What the "Download" button puts into the .md file. */
export function buildMarkdown(args: {
  agentName: string;
  prompt: string;
  answer: string;
  sources: Source[];
  modelLabel?: string;
  date?: Date;
}): string {
  const d = args.date ?? new Date();
  const lines = [
    `# ${args.agentName}`,
    "",
    `Date: ${d.toISOString().slice(0, 16).replace("T", " ")} UTC`,
  ];
  if (args.modelLabel) lines.push(`Answered by: ${args.modelLabel}`);
  lines.push("", "## Prompt", "", args.prompt, "", "## Answer", "", args.answer, "");
  if (args.sources.length > 0) {
    lines.push("## Sources", "");
    for (const s of args.sources) lines.push(`- ${s.title ? `${s.title} - ` : ""}${s.url}`);
    lines.push("");
  }
  return lines.join("\n");
}
