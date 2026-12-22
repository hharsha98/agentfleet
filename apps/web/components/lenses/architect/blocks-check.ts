// Did the architect really draw the blocks the visitor picked? The request lists
// them by name (composeArchitectRequest), the drawing has labels: compare the two
// by simple word rules, so a missing block can be seen and asked for.

import { BLOCKS, type BlockId } from "./blocks";

// Words that mean the same part in other people's drawings.
const ALSO: Record<BlockId, RegExp> = {
  web: /\b(web|website|browser|front ?end|site|spa)\b/i,
  phone: /\b(phone|mobile|ios|android)\b/i,
  partners: /\b(partners?|third[- ]part(y|ies)|external)\b/i,
  login: /\b(log ?in|sign[- ]?in|auth\w*|identity|sso|oauth)\b/i,
  gateway: /\b(gateway|load balancer|reverse proxy|api front)\b/i,
  backend: /\b(back ?end|core|server|api service|business logic)\b/i,
  ai: /\b(ai|assistant|llm|chat ?bot|language model|agent)\b/i,
  jobs: /\b(jobs?|workers?|background|scheduler)\b/i,
  notify: /\b(notif\w*|e-?mails?|push|sms|messages? to)\b/i,
  payments: /\b(pay\w*|billing|checkout)\b/i,
  db: /\b(data ?base|db|postgres\w*|mysql|sql|mongo\w*|dynamo\w*)\b/i,
  files: /\b(files?|storage|object store|blobs?|s3|media)\b/i,
  cache: /\b(cache|redis|memcached?)\b/i,
  search: /\b(search|elastic\w*|vector|index)\b/i,
  queue: /\b(queue|broker|kafka|rabbit\w*|event bus)\b/i,
  analytics: /\b(analytics|metrics|warehouse|reporting)\b/i,
};

/** The blocks named in a request that came from the Blueprint table. Empty for any other text. */
export function blocksInRequest(prompt: string): BlockId[] {
  const start = prompt.indexOf("I would like to use these building blocks:");
  if (start === -1) return [];
  const names = new Set<string>();
  for (const line of prompt.slice(start).split("\n").slice(1)) {
    const row = /^- [^:]+:\s*(.+)$/.exec(line.trim());
    if (!row) break;
    for (const name of row[1].split(",")) names.add(name.trim());
  }
  return BLOCKS.filter((b) => names.has(b.label)).map((b) => b.id);
}

export type BlocksCheck = { drawn: BlockId[]; missing: BlockId[] };

/** "File_storage" and "APIGateway" as separate words. */
function inWords(label: string): string {
  return label
    .replace(/_+/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
}

export function checkBlocks(picked: readonly BlockId[], labels: readonly string[]): BlocksCheck {
  const names = labels.flatMap((label) => [label, inWords(label)]);
  const drawn = picked.filter((id) => names.some((name) => ALSO[id].test(name)));
  return { drawn, missing: picked.filter((id) => !drawn.includes(id)) };
}

/** The follow-up that asks for the blocks that are not in the drawing. */
export function askForMissing(missing: readonly BlockId[]): string {
  const names = BLOCKS.filter((b) => missing.includes(b.id)).map((b) => b.label);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
  return `Please draw the diagram again and include ${list}, connected to the right parts. Keep everything else, and use the same names I used.`;
}
