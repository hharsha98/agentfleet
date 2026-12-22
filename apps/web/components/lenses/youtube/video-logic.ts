// Pure helpers for the YouTube lens and bench: reading lengths and view counts,
// sorting and filtering, finding the agent's reason for each video in the
// answer, and composing the request. Nothing is invented: a missing length or
// view count simply stays missing and sorts last.

import { cellUnder, isTableLine, tableRowAt } from "@/components/results/table-row";
import type { YoutubeVideo } from "@/components/results/youtube";
import { cutText } from "@/lib/text-cut";

/** "4:30" is 270 seconds, "1:02:03" is 3723, "3 h 9 min" is 11340. Null when it is not a length. */
export function lengthSeconds(length?: string): number | null {
  if (!length) return null;
  const words = /^(?:(\d+) h)?\s*(?:(\d+) min)?$/.exec(length.trim());
  if (words && (words[1] || words[2])) return Number(words[1] ?? 0) * 3600 + Number(words[2] ?? 0) * 60;
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(length.trim());
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** "128,624 views" is 128624, "1.2M views" is 1200000. */
export function viewCount(views?: string): number | null {
  if (!views) return null;
  const m = /^\s*(\d[\d,.]*)\s?([KMBkmb]?)/.exec(views);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, m[2] ? "" : ""));
  if (!Number.isFinite(n)) return null;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[m[2].toLowerCase() as "k" | "m" | "b"] ?? 1;
  return Math.round(n * mult);
}

export type VideoSort = "relevance" | "shortest" | "views";

export function sortVideos(videos: readonly YoutubeVideo[], by: VideoSort): YoutubeVideo[] {
  const list = [...videos];
  if (by === "relevance") return list;
  const key = (v: YoutubeVideo) => (by === "shortest" ? lengthSeconds(v.length) : viewCount(v.views));
  return list
    .map((v, i) => ({ v, i, k: key(v) }))
    .sort((a, b) => {
      if (a.k === null && b.k === null) return a.i - b.i;
      if (a.k === null) return 1;
      if (b.k === null) return -1;
      return (by === "shortest" ? a.k - b.k : b.k - a.k) || a.i - b.i;
    })
    .map((x) => x.v);
}

export function underTenMinutes(videos: readonly YoutubeVideo[]): YoutubeVideo[] {
  return videos.filter((v) => {
    const s = lengthSeconds(v.length);
    return s !== null && s < 600;
  });
}

function plain(s: string): string {
  return s
    .replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const ITEM_START = /^\s*(?:\d+[.)]|[-*\u2022])\s/;
const MAX_REASON = 220;

function short(reason: string): string {
  return reason.length <= MAX_REASON ? reason : `${cutText(reason, MAX_REASON).replace(/\s+\S*$/, "")} \u2026`;
}

/** The sentence in the answer that says what the video teaches or who it is for. */
export function reasonFor(answer: string, video: YoutubeVideo): string | undefined {
  const lines = answer.split("\n");
  const at = lines.findIndex((l) => l.includes(video.id));
  if (at < 0) return undefined;
  const cell = cellUnder(tableRowAt(lines, at), /teach|learn|what|why|about|summary|cover|best for|description|notes?/i);
  if (cell) return short(plain(cell));
  let start = at;
  while (start > 0 && lines[start].trim() && !ITEM_START.test(lines[start])) start--;
  let end = at;
  while (end + 1 < lines.length && lines[end + 1].trim() && !ITEM_START.test(lines[end + 1])) end++;
  const own = isTableLine(lines[at]) ? lines[at] : lines.slice(start, end + 1).join(" ");
  const text = plain(own.replace(ITEM_START, ""));
  const title = plain(video.title);
  const rest = text.replace(title, " ").replace(video.channel ? new RegExp(video.channel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g") : /$^/, " ");
  const cleaned = rest
    .replace(/\d[\d,.]*\s?[KMBkmb]?\s+views?/gi, " ")
    .replace(/\b\d{1,2}(?::\d{2}){1,2}\b/g, " ")
    .replace(/^\s*(by|from|channel:)\s/i, " ");
  const sentences = cleaned
    .split(/(?<=[.!?])\s+|\s[\u2014\u2013-]\s|\s\u00b7\s/)
    .map((s) => s.replace(/^[\s,;:|\-\u2014\u2013()]+|[\s,;:|\-\u2014\u2013()]+$/g, ""))
    .filter((s) => s.length >= 18 && !/^\d[\d:,.]*\s*(views?)?$/i.test(s) && !/\bviews\b/i.test(s));
  const best = sentences.sort((a, b) => b.length - a.length)[0];
  return best ? short(best) : undefined;
}

// -- The bench --------------------------------------------------------------

export const LEVELS = [
  { id: "beginner", label: "Beginner", text: "for a complete beginner" },
  { id: "some", label: "Some experience", text: "for someone who already knows the basics" },
  { id: "expert", label: "Expert", text: "for an experienced person who wants depth" },
] as const;
export const LENGTHS = [
  { id: "short", label: "Short", text: "Prefer short videos, under 10 minutes." },
  { id: "any", label: "Any", text: "" },
  { id: "long", label: "Long", text: "Prefer long, thorough videos, over 30 minutes." },
] as const;

export type LevelId = (typeof LEVELS)[number]["id"];
export type LengthId = (typeof LENGTHS)[number]["id"];
export type VideoBrief = { topic: string; level: LevelId; length: LengthId; count: number };

export const DEFAULT_VIDEO_BRIEF: VideoBrief = { topic: "how fast EV charging works", level: "beginner", length: "short", count: 4 };

export const TOPIC_IDEAS = ["How fast EV charging works", "Learn LangGraph", "Intro to RAG", "How LLMs are trained", "Python for data analysis"];

export function composeVideoRequest(b: VideoBrief): string {
  const topic = b.topic.trim() || DEFAULT_VIDEO_BRIEF.topic;
  const level = LEVELS.find((l) => l.id === b.level) ?? LEVELS[0];
  const length = LENGTHS.find((l) => l.id === b.length) ?? LENGTHS[1];
  const count = Math.min(6, Math.max(3, Math.round(b.count)));
  return [
    `Find the ${count} best YouTube videos about ${topic}, ${level.text}.`,
    length.text,
    "For each video give the title, the channel, the length, the link, and one sentence on what it teaches and who it is best for.",
    "Finish with the order I should watch them in.",
  ]
    .filter(Boolean)
    .join(" ");
}
