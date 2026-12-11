// Sends one spoken question to an agent and streams the answer back. Same
// flow as components/chat-ui.tsx: create a conversation on the first turn,
// then POST each message and read the streaming frames.
import { apiFetch } from "@/lib/api";
import { friendlyError, readChatStream, type ChatFrame } from "@/lib/chat-stream";

import type { VoiceErrorKind } from "./speech-logic";

export class VoiceChatError extends Error {
  kind: VoiceErrorKind;
  constructor(message: string, kind: VoiceErrorKind) {
    super(message);
    this.kind = kind;
  }
}

function kindForStatus(status: number | null): VoiceErrorKind {
  return status === 429 || status === 503 ? "busy" : "failed";
}

// The agent's answer is read aloud, so ask for something short and spoken.
// The transcript on screen shows only what you actually said.
const SPOKEN_HINT = " (I am talking to you out loud, so please answer briefly, in plain spoken sentences.)";

export type AskHandlers = {
  onToken: (textSoFar: string) => void;
  onToolStart: (name: string, args: Record<string, unknown>) => void;
  onToolDone: (name: string) => void;
  onNotice: (message: string) => void;
};

export type AskResult = {
  conversationId: string;
  reply: string;
  modelLabel: string | null;
};

export async function askAgent(opts: {
  agentId: string;
  conversationId: string | null;
  text: string;
  spoken: boolean;
  signal: AbortSignal;
  handlers: AskHandlers;
}): Promise<AskResult> {
  const { agentId, text, spoken, signal, handlers } = opts;
  let convId = opts.conversationId;

  try {
    if (!convId) {
      const res = await apiFetch("/api/v1/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId }),
        signal,
      });
      if (!res.ok) {
        throw new VoiceChatError(friendlyError(res.status), kindForStatus(res.status));
      }
      const body = (await res.json()) as { id?: unknown };
      if (typeof body.id !== "string") {
        throw new VoiceChatError("The server did not start a conversation.", "failed");
      }
      convId = body.id;
    }

    const res = await apiFetch(`/api/v1/conversations/${convId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: spoken ? text + SPOKEN_HINT : text }),
      signal,
    });
    if (!res.ok || !res.body) {
      throw new VoiceChatError(friendlyError(res.status), kindForStatus(res.status));
    }

    let reply = "";
    let modelLabel: string | null = null;
    let streamError: string | null = null;
    await readChatStream(res, (f: ChatFrame) => {
      switch (f.type) {
        case "token":
          reply += f.content;
          handlers.onToken(reply);
          break;
        case "tool_call":
          handlers.onToolStart(f.name, f.arguments);
          break;
        case "tool_result":
          handlers.onToolDone(f.name);
          break;
        case "notice":
          if (f.message) handlers.onNotice(f.message);
          break;
        case "error":
          streamError = f.message;
          break;
        case "done":
          modelLabel = f.model_label ?? null;
          break;
        default:
          break;
      }
    });

    if (!reply.trim()) {
      const msg = streamError ?? "The agent did not send an answer.";
      const busy = /busy|rate|429|quota/i.test(msg);
      throw new VoiceChatError(busy ? friendlyError(429) : msg, busy ? "busy" : "failed");
    }
    return { conversationId: convId, reply, modelLabel };
  } catch (err) {
    if (err instanceof VoiceChatError) throw err;
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new VoiceChatError(friendlyError(null), "failed");
  }
}
