// What the "Past runs" drawer lists: short titles, duplicates folded into one
// row ("ran 3 times"), and a search. Pure functions, tested in plain node.

import { cutText } from "@/lib/text-cut";

export type HistoryItem = {
  id: string;
  title?: string;
  created_at?: string;
  preview?: string;
  message_count?: number;
  answered?: boolean;
  /** Seeded demo conversation (title starts with "[demo]"). */
  sample?: boolean;
};

/** The first `max` characters, cut at a word boundary, with an ellipsis when cut. */
export function shortTitle(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = cutText(clean, max);
  const at = cut.lastIndexOf(" ");
  const base = at > max * 0.5 ? cut.slice(0, at) : cut;
  return `${base.replace(/[\s,;:.\-]+$/, "")}…`;
}

/** The first line of a history row, without the "[demo]" marker. */
export function historyTitle(it: Pick<HistoryItem, "preview" | "title">): string {
  const raw = (it.preview || it.title || "").trim().replace(/^\[demo\]\s*/i, "");
  // "New conversation" is the placeholder a run gets when it never got going.
  return raw && !/^new conversation$/i.test(raw) ? shortTitle(raw) : "Untitled run";
}

function norm(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export type HistoryGroup = {
  key: string;
  title: string;
  /** The run that opens when the row is chosen: the newest answered one, else the newest. */
  open: HistoryItem;
  count: number;
  answered: boolean;
  sample: boolean;
  newest?: string;
};

/** Same question, same row. The list keeps the order the server gave (newest first). */
export function groupHistory(items: HistoryItem[]): HistoryGroup[] {
  const groups = new Map<string, HistoryItem[]>();
  for (const it of items) {
    const key = norm((it.preview || it.title || "").replace(/^\[demo\]\s*/i, "")) || it.id;
    const list = groups.get(key);
    if (list) list.push(it);
    else groups.set(key, [it]);
  }
  return [...groups.entries()].map(([key, list]) => {
    const open = list.find((i) => i.answered) ?? list[0];
    return {
      key,
      title: historyTitle(list[0]),
      open,
      count: list.length,
      answered: list.some((i) => i.answered),
      sample: list.every((i) => i.sample),
      newest: list[0].created_at,
    };
  });
}

export function filterGroups(groups: HistoryGroup[], query: string): HistoryGroup[] {
  const q = norm(query);
  if (!q) return groups;
  return groups.filter((g) => norm(g.title).includes(q));
}

/** The search box is only worth showing once the list is long. */
export const SEARCH_FROM = 6;
