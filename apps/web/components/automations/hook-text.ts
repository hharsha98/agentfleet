// Texts for the doorbell side. Pure, so they can be tested.

/** Same sample the server uses when no message is sent. */
export const SAMPLE_PAYLOAD =
  "Customer: my charging card was charged twice for one session on 3 Dec. Please refund one of them.";

/** The word in a task that the server swaps for the message that came in. */
export const PAYLOAD_TOKEN = "{payload}";

export const SAMPLES = [
  { key: "order", title: "New order", text: "New order #1042: 2 chargers and 1 cable, total 89.00 EUR, delivery to Hamburg." },
  { key: "support", title: "New support mail", text: SAMPLE_PAYLOAD },
  { key: "signup", title: "New sign-up", text: "New sign-up: Alex Example (alex@example.com) joined the free plan today." },
];

export const DOORBELL_IDEAS = [
  {
    key: "order",
    title: "New order",
    name: "New order",
    task: "A new order came in: {payload}. Check it and write a short confirmation for the customer.",
  },
  {
    key: "support",
    title: "New support mail",
    name: "New support mail",
    task: "A customer wrote in: {payload}. Work out what they need and draft a friendly reply.",
  },
  {
    key: "signup",
    title: "New sign-up",
    name: "New sign-up",
    task: "Someone just signed up: {payload}. Write a short welcome message and note anything unusual.",
  },
];

export function hookUrl(origin: string, id: string): string {
  return `${origin}/api/v1/hooks/${id}`;
}

/** curl example reading the secret from a shell variable, never the real secret. */
export function curlExample(url: string): string {
  return `curl -X POST ${url} \\\n  -H "Authorization: Bearer $WEBHOOK_SECRET" \\\n  -d '{"payload":"..."}'`;
}

/** Puts the token into `text` at the cursor (or replaces the selection). Returns the new text and cursor. */
export function insertToken(text: string, start: number, end: number): { text: string; cursor: number } {
  const from = Math.max(0, Math.min(start, text.length));
  const to = Math.max(from, Math.min(end, text.length));
  return { text: text.slice(0, from) + PAYLOAD_TOKEN + text.slice(to), cursor: from + PAYLOAD_TOKEN.length };
}

/** "just now" for a ring in the last minute, or up to a minute ahead (clock differences), else null. */
export function isJustNow(at: Date, now: Date): boolean {
  const diff = at.getTime() - now.getTime();
  return diff <= 60_000 && diff > -60_000;
}

/** Splits a task into plain pieces and the places where the message goes in. */
export function splitPayload(text: string): { text: string; token: boolean }[] {
  return text
    .split(PAYLOAD_TOKEN)
    .flatMap((part, i, all) => [
      ...(part ? [{ text: part, token: false }] : []),
      ...(i < all.length - 1 ? [{ text: "the message", token: true }] : []),
    ]);
}
