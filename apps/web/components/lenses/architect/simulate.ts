// Two small stories for the Blueprint table: what one request does on its way
// through the system, and what happens when a part breaks. Both only follow the
// links on the table and use fixed sentences, so they are rules of thumb and
// labelled as such, never as AI.

import { autoLinks, blockById, copiesFor, formatUsers, readCopiesFor, type BlockId } from "./blocks";

// -- One request on its way -----------------------------------------------------

export type StoryStep = { id: BlockId; from: BlockId | null; text: string };

const APPS: readonly BlockId[] = ["web", "phone", "partners"];

// The order in which a request meets the parts.
const WAY: readonly BlockId[] = [
  "login",
  "gateway",
  "backend",
  "cache",
  "db",
  "ai",
  "search",
  "payments",
  "files",
  "queue",
  "jobs",
  "notify",
  "analytics",
];

type Sentence = (has: (id: BlockId) => boolean) => string;

const STORY: Record<BlockId, Sentence> = {
  web: () => "Someone opens the Web app and presses a button.",
  phone: () => "Someone opens the Phone app and presses a button.",
  partners: () => "A partner's program asks for something.",
  login: () => "Login checks who is asking.",
  gateway: () => "The API gateway sends the request to the right place.",
  backend: () => "The Backend does the work.",
  cache: () => "The Cache looks whether the answer is already there.",
  db: (has) => (has("cache") ? "If it is not, the Database looks it up." : "The Database looks it up."),
  ai: () => "The AI assistant puts the answer into words.",
  search: (has) => (has("ai") ? "It takes the facts from Search, so it does not have to guess." : "Search finds the right entries."),
  payments: () => "Payments takes the money and keeps a receipt.",
  files: () => "File storage adds the pictures and documents.",
  queue: () => "Slow work goes into the Message queue, so nobody waits for it.",
  jobs: (has) => (has("queue") ? "Background jobs pick it up, one by one." : "Background jobs do the slow part later."),
  notify: () => "Notifications tell people that it is done.",
  analytics: () => "Analytics counts it, without slowing anyone down.",
};

/** The stops of one request, in order. Only parts it can really reach over the drawn links. */
export function requestStory(selection: readonly BlockId[]): StoryStep[] {
  const on = new Set(selection);
  const has = (id: BlockId) => on.has(id);
  const start = APPS.find(has);
  if (!start) return [];
  const links = autoLinks(selection);
  const steps: StoryStep[] = [{ id: start, from: null, text: STORY[start](has) }];
  for (const id of WAY) {
    if (!has(id)) continue;
    const from = [...steps].reverse().find((s) => links.some((l) => l.from === s.id && l.to === id));
    if (from) steps.push({ id, from: from.id, text: STORY[id](has) });
  }
  return steps;
}

// -- What if a part breaks? -------------------------------------------------------

export type Outage = {
  /** bad: people cannot go on. slow: it still works, but worse. fine: hardly anyone notices. */
  tone: "bad" | "slow" | "fine";
  text: string;
  /** Parts that no request can reach any more. */
  lost: BlockId[];
};

/** Every part a request can still reach when `broken` is out of order. */
function reachable(selection: readonly BlockId[], broken: BlockId | null): Set<BlockId> {
  const links = autoLinks(selection);
  const seen = new Set<BlockId>(APPS.filter((a) => selection.includes(a) && a !== broken));
  const todo = [...seen];
  while (todo.length > 0) {
    const at = todo.pop();
    for (const l of links) {
      if (l.from !== at || l.to === broken || seen.has(l.to)) continue;
      seen.add(l.to);
      todo.push(l.to);
    }
  }
  return seen;
}

function cutOff(selection: readonly BlockId[], broken: BlockId): BlockId[] {
  const before = reachable(selection, null);
  const after = reachable(selection, broken);
  return selection.filter((id) => id !== broken && before.has(id) && !after.has(id));
}

export function breakPart(selection: readonly BlockId[], broken: BlockId, users: number): Outage {
  const has = (id: BlockId) => selection.includes(id);
  const lost = () => cutOff(selection, broken);
  const copies = copiesFor(users);
  const readCopies = readCopiesFor(users);
  const otherApp = APPS.find((a) => a !== broken && has(a));

  switch (broken) {
    case "web":
    case "phone":
    case "partners":
      return otherApp
        ? { tone: "slow", text: `Nobody gets in this way. The ${blockById(otherApp)?.label} still works.`, lost: [] }
        : { tone: "bad", text: "This is the only way in, so nobody can use anything until it is back.", lost: lost() };
    case "login":
      return { tone: "bad", text: "Nobody can sign in, so nobody gets any further.", lost: lost() };
    case "gateway":
      return { tone: "bad", text: "Every request stops at the front door. Plan a spare one.", lost: lost() };
    case "backend":
      return copies > 1
        ? {
            tone: "fine",
            text: `One of the ${copies} copies stops. The ${copies === 2 ? "other one takes" : `other ${copies - 1} take`} over, so people notice nothing.`,
            lost: [],
          }
        : { tone: "bad", text: "There is only one copy, so everything behind it goes quiet. A second copy would keep you running.", lost: lost() };
    case "db":
      return readCopies > 0
        ? { tone: "slow", text: `The ${readCopies} read-only copies still answer, but nothing new can be saved until it is back.`, lost: [] }
        : { tone: "bad", text: "Nothing can be read or saved. This is the first part to keep a spare copy of.", lost: lost() };
    case "cache":
      return {
        tone: "slow",
        text:
          users >= 200_000
            ? `It still works, only slower: the Database now answers every question itself. With ${formatUsers(users)} people that may be too much for it.`
            : "It still works, only slower: the Database now answers every question itself.",
        lost: [],
      };
    case "ai":
      return { tone: "slow", text: "The assistant goes quiet. Everything else works, so show a friendly note instead.", lost: lost() };
    case "search":
      return has("ai")
        ? { tone: "slow", text: "The AI assistant can no longer look things up. Better let it say so than let it guess.", lost: [] }
        : { tone: "slow", text: "Nobody can search. People can still open things one by one.", lost: [] };
    case "payments":
      return { tone: "slow", text: "Nobody can pay. People can still look around.", lost: [] };
    case "files":
      return { tone: "slow", text: "Pictures and documents do not load. The rest still works.", lost: [] };
    case "queue":
      return { tone: "slow", text: "Slow tasks have no waiting line any more, so in busy moments some are turned away.", lost: lost() };
    case "jobs":
      return has("queue")
        ? { tone: "slow", text: "The slow work stops, but nothing is lost: the Message queue keeps it until they are back.", lost: lost() }
        : { tone: "slow", text: "The slow work stops, and tasks that were running are lost. A Message queue would keep them.", lost: lost() };
    case "notify":
      return { tone: "fine", text: "No messages go out. People can still use everything else.", lost: [] };
    case "analytics":
      return { tone: "fine", text: "You stop counting. People notice nothing.", lost: [] };
  }
}
