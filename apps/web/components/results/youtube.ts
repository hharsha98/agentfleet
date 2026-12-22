// Finds YouTube links in an answer and turns each one into a video card:
// real thumbnail, title, and (when the answer or the search result lists
// them next to the link) channel, length and views. Pure text parsing, no
// network. Nothing is invented: a field that is not in the text stays empty.

import type { ToolData } from "@/lib/tool-data";

import { urlKey } from "./source-match";

export type YoutubeVideo = {
  id: string;
  url: string;
  title: string;
  channel?: string;
  length?: string;
  views?: string;
  thumb: string;
};

const URL_RE = /https?:\/\/[^\s<>"'`)\]\\]+/g;
const ITEM_START_RE = /^\s*(?:\d+[.)]|[-*•])\s/;
const LENGTH_RE = /\b(\d{1,2}:\d{2}:\d{2}|\d{1,3}:\d{2})\b/;
const VIEWS_RE = /(\d[\d,.]*\s?[KMBkmb]?)\s+views\b/;
const MAX_VIDEOS = 12;

export function thumbnailUrl(id: string): string {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?]+$/, "");
}

/** The video id when a URL is a YouTube watch / youtu.be / shorts / embed link. */
export function youtubeId(url: string): string | null {
  const key = urlKey(url);
  if (!key.startsWith("yt:")) return null;
  const id = key.slice(3);
  return /^[\w-]{6,}$/.test(id) ? id : null;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstMatch(text: string, res: RegExp[]): string | undefined {
  for (const re of res) {
    const m = re.exec(text);
    const v = m?.[1]?.trim().replace(/[\s,;:\-–—|]+$/, "");
    if (v && v.length >= 2 && v.length <= 60) return v;
  }
  return undefined;
}

const NAME = "([^,\\n(\\u00b7\\u2014|]+?)";
const END = "(?=\\s*(?:,|\\(|\\u00b7|\\u2014|\\||\\s-\\s|\\.(?=\\s|$)|$))";

function parseChannel(text: string): string | undefined {
  return firstMatch(text, [
    new RegExp(`\\bby\\s+${NAME}${END}`, "i"),
    new RegExp(`\\bchannel:\\s*${NAME}${END}`, "i"),
    new RegExp(`\\bfrom\\s+${NAME}${END}`, "i"),
  ]);
}

/** The lines that make up the list item (or paragraph) around line `i`. */
function itemLines(lines: string[], i: number): string[] {
  let start = i;
  while (start > 0 && lines[start].trim() && !ITEM_START_RE.test(lines[start])) start--;
  if (!lines[start].trim()) start++;
  let end = i;
  while (end + 1 < lines.length && lines[end + 1].trim() && !ITEM_START_RE.test(lines[end + 1])) end++;
  return lines.slice(start, end + 1);
}

type Meta = { title?: string; channel?: string; length?: string; views?: string };

/** "1. Title — Channel · 4:30 · 128,624 views · 4mo ago" (the search tool's format). */
const PREVIEW_HEAD_RE =
  /^\s*(?:\d+[.)]\s*)?(.+?)\s+[—–]\s+([^·\n]+?)\s+·\s+(\d{1,2}(?::\d{2}){1,2})(?:\s+·\s+(\d[\d,.]*\s?[KMBkmb]?)\s+views)?/;

function metaFromPreviews(previews: string[]): Map<string, Meta> {
  const out = new Map<string, Meta>();
  for (const preview of previews) {
    const lines = preview.split("\n");
    lines.forEach((line, j) => {
      for (const m of line.matchAll(URL_RE)) {
        const id = youtubeId(cleanUrl(m[0]));
        if (!id || out.has(id)) continue;
        for (let k = j - 1; k >= Math.max(0, j - 2); k--) {
          const head = PREVIEW_HEAD_RE.exec(lines[k]);
          if (head) {
            out.set(id, {
              title: head[1].trim(),
              channel: head[2].trim(),
              length: head[3],
              views: head[4] ? `${head[4].trim()} views` : undefined,
            });
            break;
          }
        }
      }
    });
  }
  return out;
}

/** Title, channel, length and views from complete search results (the preview is cut short). */
function metaFromData(results: (ToolData | undefined)[]): Map<string, Meta> {
  const out = new Map<string, Meta>();
  for (const data of results) {
    if (data?.kind !== "videos") continue;
    for (const v of data.items) {
      const id = youtubeId(v.url);
      if (id) out.set(id, { title: v.title, channel: v.channel, length: v.length, views: v.views });
    }
  }
  return out;
}

export function extractYoutubeVideos(
  answer: string,
  previews: string[] = [],
  known: (ToolData | undefined)[] = [],
): YoutubeVideo[] {
  if (!answer) return [];
  const fromPreview = new Map([...metaFromPreviews(previews), ...metaFromData(known)]);
  const lines = answer.split("\n");
  const videos: YoutubeVideo[] = [];
  const seen = new Set<string>();

  lines.forEach((line, i) => {
    for (const m of line.matchAll(URL_RE)) {
      const url = cleanUrl(m[0]);
      const id = youtubeId(url);
      if (!id || seen.has(id)) continue;
      seen.add(id);

      const item = itemLines(lines, i).join(" ");

      // Title: the markdown link text when it is words, else the first bold run.
      let title: string | undefined;
      for (const lm of item.matchAll(/\[([^\]\n]{1,200})\]\((https?:\/\/[^)\s]+)\)/g)) {
        if (youtubeId(lm[2]) === id && !/^https?:\/\//i.test(lm[1].trim())) {
          title = lm[1].replace(/\*\*/g, "").trim();
          break;
        }
      }
      const bold = /\*\*([^*\n]{3,160})\*\*/.exec(item);
      if (!title && bold) title = bold[1].trim();

      // Text that follows the title is where channel, length and views live.
      const afterTitle = bold ? item.slice((bold.index ?? 0) + bold[0].length) : item;
      const flat = stripMarkdown(afterTitle);
      const channel = parseChannel(flat);
      const length = LENGTH_RE.exec(flat)?.[1];
      const viewsRaw = VIEWS_RE.exec(flat)?.[1];

      const fallback = fromPreview.get(id);
      videos.push({
        id,
        url,
        title: title || fallback?.title || stripMarkdown(item).slice(0, 80) || "YouTube video",
        channel: channel ?? fallback?.channel,
        length: length ?? fallback?.length,
        views: viewsRaw ? `${viewsRaw.trim()} views` : fallback?.views,
        thumb: thumbnailUrl(id),
      });
    }
  });
  return videos.slice(0, MAX_VIDEOS);
}
