// What a tool returned, as data instead of a cut-off text preview. The API adds
// it to `tool_result` stream frames and to saved messages (tool_calls[].data),
// so pages can draw tables, source cards and videos from the real result.

export type Cell = string | number | boolean | null;

export type ToolData =
  | { kind: "table"; columns: string[]; rows: Cell[][]; row_count: number; truncated: boolean }
  | { kind: "links"; items: { title: string; url: string; snippet?: string }[] }
  | {
      kind: "videos";
      items: { title: string; url: string; channel?: string; length?: string; views?: string; published?: string }[];
    }
  | { kind: "passages"; items: { document: string; text: string; relevance?: number }[] };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isCell = (v: unknown): v is Cell =>
  v === null || typeof v === "string" || typeof v === "number" || typeof v === "boolean";

const optional = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

const isHttpUrl = (v: unknown): v is string => typeof v === "string" && /^https?:\/\//i.test(v);

/** Read the `data` field defensively: anything unexpected becomes undefined. */
export function parseToolData(raw: unknown): ToolData | undefined {
  if (!isRecord(raw)) return undefined;
  if (raw.kind === "table") {
    if (!Array.isArray(raw.columns) || !Array.isArray(raw.rows)) return undefined;
    const columns = raw.columns.map(String);
    const rows = raw.rows.filter(
      (r): r is Cell[] => Array.isArray(r) && r.length === columns.length && r.every(isCell),
    );
    if (columns.length === 0) return undefined;
    return {
      kind: "table",
      columns,
      rows,
      row_count: typeof raw.row_count === "number" ? raw.row_count : rows.length,
      truncated: raw.truncated === true,
    };
  }
  if (!Array.isArray(raw.items)) return undefined;
  const items = raw.items.filter(isRecord);
  if (raw.kind === "links") {
    return {
      kind: "links",
      items: items.flatMap((i) =>
        isHttpUrl(i.url) ? [{ title: String(i.title || i.url), url: i.url, snippet: optional(i.snippet) }] : [],
      ),
    };
  }
  if (raw.kind === "videos") {
    return {
      kind: "videos",
      items: items.flatMap((i) =>
        isHttpUrl(i.url)
          ? [
              {
                title: String(i.title || "Video"),
                url: i.url,
                channel: optional(i.channel),
                length: optional(i.length),
                views: optional(i.views),
                published: optional(i.published),
              },
            ]
          : [],
      ),
    };
  }
  if (raw.kind === "passages") {
    return {
      kind: "passages",
      items: items.flatMap((i) =>
        typeof i.text === "string" && i.text
          ? [
              {
                document: String(i.document || "Document"),
                text: i.text,
                relevance: typeof i.relevance === "number" ? i.relevance : undefined,
              },
            ]
          : [],
      ),
    };
  }
  return undefined;
}
