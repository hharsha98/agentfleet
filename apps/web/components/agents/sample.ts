// A short, real excerpt from a saved run ("Recorded run, 9 Dec"), used in the
// spotlight. Pure parsing; the fetching lives in use-agent-extras.ts.

export type RecordedSample = {
  prompt: string;
  /** Plain text, markdown marks removed, cut at a word boundary. */
  text: string;
  capturedAt?: string;
  durationMs?: number;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** Take the saved answer's text and tidy it into a few readable lines. */
export function tidyExcerpt(text: string, max = 240): string {
  const flat = text
    .replace(/\*\*/g, "")
    .replace(/^\s*[*-]\s+/gm, "")
    .replace(/^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,;:\s]+$/, "")}...`;
}

export function parseSample(raw: unknown): RecordedSample | null {
  if (!isRecord(raw) || !Array.isArray(raw.events) || typeof raw.prompt !== "string") return null;
  let answer = "";
  for (const e of raw.events) {
    if (!isRecord(e) || !isRecord(e.event)) continue;
    if (e.event.type === "token" && typeof e.event.content === "string") answer += e.event.content;
  }
  const text = tidyExcerpt(answer);
  if (!text) return null;
  return {
    prompt: raw.prompt,
    text,
    capturedAt: typeof raw.captured_at === "string" ? raw.captured_at : undefined,
    durationMs: typeof raw.real_duration_ms === "number" ? raw.real_duration_ms : undefined,
  };
}
