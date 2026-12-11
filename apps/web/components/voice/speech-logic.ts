// Pure logic for the browser voice page: no React, no browser APIs, so it can
// be unit-tested in plain node (speech-logic.test.ts).

// ---------------------------------------------------------------- text for speech

/** Markdown and link noise out, so a voice does not read "asterisk asterisk". */
export function stripForSpeech(markdown: string): string {
  let t = markdown ?? "";
  // fenced code blocks are not worth reading aloud
  t = t.replace(/```[\s\S]*?```/g, " ");
  // images, then links: keep the visible text
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // bare urls
  t = t.replace(/https?:\/\/\S+/g, "");
  // inline code, bold, italics, headings, quotes, list markers
  t = t.replace(/`([^`]*)`/g, "$1");
  t = t.replace(/(\*\*|__)(.*?)\1/g, "$2");
  t = t.replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,!?:;]|$)/g, "$1$2");
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  t = t.replace(/^\s*>\s?/gm, "");
  t = t.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "");
  // table rules and pipes
  t = t.replace(/^\s*\|?[-:| ]{3,}\|?\s*$/gm, " ");
  t = t.replace(/\|/g, ", ");
  // leftover emphasis characters
  t = t.replace(/[*_~]{1,3}/g, "");
  // citations like [1] or [12]
  t = t.replace(/\[\d{1,3}\]/g, "");
  return t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

const ABBREVIATIONS = new Set([
  "e.g",
  "i.e",
  "etc",
  "vs",
  "mr",
  "mrs",
  "ms",
  "dr",
  "prof",
  "st",
  "no",
  "inc",
  "ltd",
  "fig",
  "approx",
]);

/**
 * Split text into sentences for speaking one at a time (and highlighting the
 * one being spoken). Keeps decimals ("3.5"), common abbreviations and
 * initials together. Line breaks also end a sentence.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const paragraphs = (text ?? "").split(/\n+/);
  for (const para of paragraphs) {
    const p = para.trim();
    if (!p) continue;
    let current = "";
    for (let i = 0; i < p.length; i++) {
      const ch = p[i];
      current += ch;
      if (ch !== "." && ch !== "!" && ch !== "?") continue;
      const next = p[i + 1];
      // a sentence ends only before whitespace, a closing quote or the end
      if (next !== undefined && !/[\s"')\]]/.test(next)) continue;
      if (ch === ".") {
        const lastWord = (current.match(/([A-Za-z.]+)\.$/)?.[1] ?? "").toLowerCase();
        if (ABBREVIATIONS.has(lastWord)) continue;
        // a single capital letter before the dot is an initial ("J. Smith")
        if (/(^|\s)[A-Z]\.$/.test(current)) continue;
      }
      // swallow closing quotes or brackets that follow
      while (p[i + 1] !== undefined && /["')\]]/.test(p[i + 1])) {
        i++;
        current += p[i];
      }
      const s = current.trim();
      if (s) out.push(s);
      current = "";
    }
    const rest = current.trim();
    if (rest) out.push(rest);
  }
  return out;
}

/** The sentences that fit a spoken budget. Always keeps at least one. */
export function limitForSpeech(sentences: string[], maxChars: number): string[] {
  if (sentences.length === 0) return [];
  const kept: string[] = [];
  let used = 0;
  for (const s of sentences) {
    if (kept.length > 0 && used + s.length > maxChars) break;
    kept.push(s);
    used += s.length;
  }
  return kept;
}

// ------------------------------------------------------------- microphone level

/** Root-mean-square of byte time-domain samples (128 = silence). 0..1. */
export function rmsFromBytes(bytes: ArrayLike<number>): number {
  const n = bytes.length;
  if (n === 0) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = (bytes[i] - 128) / 128;
    sum += v * v;
  }
  return Math.sqrt(sum / n);
}

/**
 * Turn an RMS value into a 0..1 level for the ring. Speech RMS sits around
 * 0.02 to 0.3, so a small noise floor is removed and the rest is stretched.
 */
export function levelFromRms(rms: number): number {
  const floor = 0.012;
  const ceiling = 0.22;
  if (!Number.isFinite(rms) || rms <= floor) return 0;
  return Math.min(1, (rms - floor) / (ceiling - floor));
}

/** Fast rise, slow fall, so the ring follows your voice without flicker. */
export function smoothLevel(previous: number, raw: number, rise = 0.55, fall = 0.12): number {
  const k = raw > previous ? rise : fall;
  const next = previous + (raw - previous) * k;
  return next < 0.002 ? 0 : Math.min(1, next);
}

// ------------------------------------------------------------------- errors

export type VoiceErrorKind =
  | "denied" // microphone permission refused
  | "no-mic" // no microphone found
  | "no-speech" // nothing heard
  | "blocked" // speech service switched off (e.g. Siri and Dictation off in Safari)
  | "network" // speech service could not be reached
  | "busy" // the AI models are rate limited
  | "failed"; // anything else

export const VOICE_ERROR_TEXT: Record<VoiceErrorKind, { title: string; help: string }> = {
  denied: {
    title: "The microphone is blocked",
    help: "Click the lock icon next to the web address, set Microphone to Allow, then reload this page. You can also type your question below.",
  },
  "no-mic": {
    title: "No microphone found",
    help: "Plug in or switch on a microphone, then try again. You can also type your question below.",
  },
  "no-speech": {
    title: "I did not hear anything",
    help: "Check that the right microphone is selected, then try again.",
  },
  blocked: {
    title: "Speech recognition is switched off",
    help: "On Safari, turn on Siri and Dictation in system settings. You can also type your question below.",
  },
  network: {
    title: "The speech service could not be reached",
    help: "Your browser sends audio to its own speech service. Check your connection and try again.",
  },
  busy: {
    title: "The free AI models are busy",
    help: "Try again in a minute.",
  },
  failed: {
    title: "Something went wrong",
    help: "Please try again.",
  },
};

/** SpeechRecognition error codes to our kinds. null means "ignore" (we aborted on purpose). */
export function mapRecognitionError(code: string): VoiceErrorKind | null {
  switch (code) {
    case "not-allowed":
      return "denied";
    case "service-not-allowed":
      return "blocked";
    case "audio-capture":
      return "no-mic";
    case "no-speech":
      return "no-speech";
    case "network":
      return "network";
    case "aborted":
      return null;
    default:
      return "failed";
  }
}

/** getUserMedia error names to our kinds. */
export function mapMicError(name: string): VoiceErrorKind {
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return "denied";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return "no-mic";
  }
  return "failed";
}

// ----------------------------------------------------------- tool steps in words

function clip(text: string, max = 60): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 3).trimEnd()}...` : t;
}

/** One plain-words line for a tool call, e.g. 'Searching the web for "gas prices"'. */
export function toolStepText(name: string, args: Record<string, unknown> | undefined): string {
  const q = typeof args?.query === "string" ? args.query : "";
  const url = typeof args?.url === "string" ? args.url : "";
  const withQuery = (base: string) => (q ? `${base} for "${clip(q)}"` : base);
  switch (name) {
    case "web_search":
      return withQuery("Searching the web");
    case "fetch_url":
      return url ? `Reading ${clip(url.replace(/^https?:\/\//, ""), 40)}` : "Reading a web page";
    case "youtube_search":
      return withQuery("Searching YouTube");
    case "youtube_video":
      return "Reading a YouTube video";
    case "search_documents":
      return withQuery("Looking through your documents");
    case "sql_query":
      return "Asking the database";
    case "send_slack":
      return "Posting to Slack";
    case "push_to_crm":
      return "Saving a contact to the CRM";
    default:
      return `Using the ${name.replace(/_/g, " ")} tool`;
  }
}

// ---------------------------------------------------------------- state machine

export type VoicePhase = "ready" | "listening" | "thinking" | "speaking";

export type VoiceState = {
  phase: VoicePhase;
  /** Words recognised so far in this turn (not final yet). */
  interim: string;
  error: VoiceErrorKind | null;
};

export type VoiceEvent =
  | { type: "listen" }
  | { type: "interim"; text: string }
  | { type: "heard"; text: string } // listening ended with words: send them
  | { type: "typed"; text: string } // a typed question was sent from ready
  | { type: "heard-nothing" } // listening ended with no words
  | { type: "reply"; speak: boolean } // the reply is complete
  | { type: "spoken" } // speech finished or was stopped
  | { type: "cancel" } // user stopped listening, thinking or speaking
  | { type: "fail"; error: VoiceErrorKind };

export const INITIAL_VOICE_STATE: VoiceState = { phase: "ready", interim: "", error: null };

export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  switch (event.type) {
    case "listen":
      // a turn starts from ready (also after an error), never mid-turn
      return state.phase === "ready" ? { phase: "listening", interim: "", error: null } : state;
    case "interim":
      return state.phase === "listening" ? { ...state, interim: event.text } : state;
    case "heard":
      return state.phase === "listening"
        ? { phase: "thinking", interim: event.text, error: null }
        : state;
    case "typed":
      return state.phase === "ready"
        ? { phase: "thinking", interim: event.text, error: null }
        : state;
    case "heard-nothing":
      return state.phase === "listening" ? { phase: "ready", interim: "", error: null } : state;
    case "reply":
      return state.phase === "thinking"
        ? { phase: event.speak ? "speaking" : "ready", interim: "", error: null }
        : state;
    case "spoken":
      return state.phase === "speaking" ? { ...state, phase: "ready" } : state;
    case "cancel":
      return { phase: "ready", interim: "", error: null };
    case "fail":
      return { phase: "ready", interim: "", error: event.error };
    default:
      return state;
  }
}

// ----------------------------------------------------------- hold or tap press

/** A release sooner than this after a press counts as a tap (stay listening). */
export const TAP_MS = 350;

export function isTap(pressedAt: number, releasedAt: number): boolean {
  return releasedAt - pressedAt < TAP_MS;
}

// ------------------------------------------------------------------- transcript

export type TranscriptEntry = {
  id: number;
  role: "you" | "agent";
  text: string;
};

export function transcriptToText(entries: TranscriptEntry[], agentName: string): string {
  return entries
    .map((e) => `${e.role === "you" ? "You" : agentName}: ${e.text}`)
    .join("\n\n");
}
