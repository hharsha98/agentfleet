// Small, typed reader for the chat streaming protocol
// (POST /api/v1/conversations/{id}/messages answers with `data: {json}\n\n`
// lines). Kept free of React and of imports so it can be unit-tested in plain
// node. Every field the server may omit is optional here; unknown frame types
// are dropped so a newer backend never breaks an older page.

import { parseToolData, type ToolData } from "./tool-data";
import { plainError } from "@/lib/plain-error";

export type ChatUsage = {
  tokens_in?: number;
  tokens_out?: number;
  cost_usd?: number;
  latency_ms?: number;
};

export type ChatFrame =
  | { type: "token"; content: string }
  | { type: "tool_call"; name: string; arguments: Record<string, unknown> }
  | { type: "tool_result"; name: string; preview: string; data?: ToolData }
  /** The text written so far only announced a tool call: throw it away. */
  | { type: "reset_answer" }
  | { type: "guardrail"; tool: string; flags: unknown }
  | {
      type: "notice";
      kind: string;
      message: string;
      attempt?: number;
      of?: number;
      model_label?: string;
    }
  | { type: "error"; message: string }
  | { type: "done"; usage?: ChatUsage; model?: string; model_label?: string };

function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** Turn one parsed JSON object into a typed frame, or null when unknown. */
export function normalizeFrame(raw: unknown): ChatFrame | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  switch (d.type) {
    case "token":
      return { type: "token", content: str(d.content) };
    case "tool_call": {
      const args =
        d.arguments && typeof d.arguments === "object" && !Array.isArray(d.arguments)
          ? (d.arguments as Record<string, unknown>)
          : {};
      return { type: "tool_call", name: str(d.name, "tool"), arguments: args };
    }
    case "tool_result":
      const data = parseToolData(d.data);
      return {
        type: "tool_result",
        name: str(d.name, "tool"),
        preview: str(d.preview),
        ...(data ? { data } : {}),
      };
    case "reset_answer":
      return { type: "reset_answer" };
    case "guardrail":
      return { type: "guardrail", tool: str(d.tool), flags: d.flags };
    case "notice":
      return {
        type: "notice",
        kind: str(d.kind, "notice"),
        message: plainError(str(d.message)),
        attempt: num(d.attempt),
        of: num(d.of),
        model_label: typeof d.model_label === "string" ? d.model_label : undefined,
      };
    case "error":
      return { type: "error", message: plainError(str(d.message, "Something went wrong.")) };
    case "done": {
      const usage =
        d.usage && typeof d.usage === "object" ? (d.usage as ChatUsage) : undefined;
      return {
        type: "done",
        usage,
        model: typeof d.model === "string" ? d.model : undefined,
        model_label: typeof d.model_label === "string" ? d.model_label : undefined,
      };
    }
    default:
      return null;
  }
}

/**
 * Incremental parser: feed it text chunks (frames may be split anywhere),
 * get back the complete frames found so far. Malformed JSON is skipped.
 */
export function createFrameParser() {
  let buffer = "";
  function parseBlock(block: string, out: ChatFrame[]) {
    const line = block.trim();
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    try {
      const frame = normalizeFrame(JSON.parse(payload));
      if (frame) out.push(frame);
    } catch {
      // one malformed frame must not kill the stream
    }
  }
  return {
    push(chunk: string): ChatFrame[] {
      buffer += chunk.replace(/\r\n/g, "\n");
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      const out: ChatFrame[] = [];
      for (const b of blocks) parseBlock(b, out);
      return out;
    },
    /** Call once the stream has ended to parse a final unterminated frame. */
    flush(): ChatFrame[] {
      const out: ChatFrame[] = [];
      if (buffer.trim()) parseBlock(buffer, out);
      buffer = "";
      return out;
    },
  };
}

/** Read a streaming Response to the end, calling onFrame for each frame. */
export async function readChatStream(
  res: Response,
  onFrame: (frame: ChatFrame) => void,
): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createFrameParser();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const f of parser.push(decoder.decode(value, { stream: true }))) onFrame(f);
  }
  for (const f of parser.flush()) onFrame(f);
}

/** Plain-English message for a failed request or a thrown network error. */
export function friendlyError(status: number | null, fallback?: string): string {
  if (status === 429 || status === 503) {
    return "The free AI models are busy right now. Try again in a minute.";
  }
  if (status === null) {
    return "We could not reach the server. Check your connection and try again.";
  }
  if (status === 401 || status === 403) {
    return "Your sign-in has expired. Reload the page and sign in again.";
  }
  return fallback && fallback.length > 0
    ? fallback
    : "Something went wrong on our side. Please try again.";
}
