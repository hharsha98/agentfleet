// The Blueprint table's building blocks and its rules of thumb. Pure data and
// functions (no React), so every rule can be tested. Nothing here is AI: the
// links, the copies and the hints come from simple rules and are labelled as
// rules of thumb wherever the visitor sees them.

import type { Hue, IconName } from "@/components/landing/icons";

export type LayerId = "people" | "door" | "services" | "data";

export type Layer = { id: LayerId; label: string; y: number };

/** Top to bottom. `y` is the row's centre in percent of the canvas. */
export const LAYERS: readonly Layer[] = [
  { id: "people", label: "People and apps", y: 13 },
  { id: "door", label: "Front door", y: 37 },
  { id: "services", label: "Services", y: 61 },
  { id: "data", label: "Data", y: 85 },
];

export type BlockId =
  | "web"
  | "phone"
  | "partners"
  | "login"
  | "gateway"
  | "backend"
  | "ai"
  | "jobs"
  | "notify"
  | "payments"
  | "db"
  | "files"
  | "cache"
  | "search"
  | "queue"
  | "analytics";

export type Block = {
  id: BlockId;
  label: string;
  layer: LayerId;
  icon: IconName;
  hue: Hue;
  /** One plain sentence: what this block is for. */
  purpose: string;
};

export const BLOCKS: readonly Block[] = [
  { id: "web", label: "Web app", layer: "people", icon: "globe", hue: "green", purpose: "The website people open in their browser." },
  { id: "phone", label: "Phone app", layer: "people", icon: "smartphone", hue: "green", purpose: "The app people install on their phone." },
  { id: "partners", label: "Partner systems", layer: "people", icon: "plug", hue: "green", purpose: "Other companies' software that talks to yours." },
  { id: "login", label: "Login", layer: "door", icon: "key", hue: "blue", purpose: "Checks who someone is before they get in." },
  { id: "gateway", label: "API gateway", layer: "door", icon: "network", hue: "blue", purpose: "One front door that sends every request to the right place." },
  { id: "backend", label: "Backend", layer: "services", icon: "server", hue: "violet", purpose: "The main program that holds your rules and does the work." },
  { id: "ai", label: "AI assistant", layer: "services", icon: "bot", hue: "violet", purpose: "Answers questions in plain language, using your data." },
  { id: "jobs", label: "Background jobs", layer: "services", icon: "clock", hue: "violet", purpose: "Does slow work in the background so people do not wait." },
  { id: "notify", label: "Notifications", layer: "services", icon: "bell", hue: "violet", purpose: "Sends emails and push messages to your people." },
  { id: "payments", label: "Payments", layer: "services", icon: "credit-card", hue: "violet", purpose: "Takes money and keeps a record of who paid." },
  { id: "db", label: "Database", layer: "data", icon: "database", hue: "cyan", purpose: "The safe place where your main information lives." },
  { id: "files", label: "File storage", layer: "data", icon: "folder", hue: "cyan", purpose: "Keeps pictures, documents and other big files." },
  { id: "cache", label: "Cache", layer: "data", icon: "zap", hue: "amber", purpose: "A fast memory for answers you give again and again." },
  { id: "search", label: "Search", layer: "data", icon: "search", hue: "cyan", purpose: "Finds things quickly in a lot of text." },
  { id: "queue", label: "Message queue", layer: "data", icon: "inbox", hue: "amber", purpose: "A waiting line that hands tasks over one by one." },
  { id: "analytics", label: "Analytics", layer: "data", icon: "chart-column", hue: "cyan", purpose: "Counts what happens so you can learn from it." },
];

const BY_ID = new Map<string, Block>(BLOCKS.map((b) => [b.id, b]));

export function blockById(id: string): Block | undefined {
  return BY_ID.get(id);
}

/** Keep the catalogue's order and drop unknown or repeated ids. */
export function normalizeSelection(ids: readonly string[]): BlockId[] {
  const wanted = new Set(ids);
  return BLOCKS.filter((b) => wanted.has(b.id)).map((b) => b.id);
}

// -- Links ------------------------------------------------------------------

export type BlockLink = { from: BlockId; to: BlockId };

/**
 * Which blocks talk to which, by simple rules. The rules only use blocks that
 * are on the table, so removing a block makes its neighbours reconnect.
 */
export function autoLinks(selection: readonly BlockId[]): BlockLink[] {
  const on = new Set<BlockId>(selection);
  const has = (id: BlockId) => on.has(id);
  const first = (...ids: BlockId[]): BlockId | undefined => ids.find(has);
  const out: BlockLink[] = [];
  const seen = new Set<string>();
  const add = (from: BlockId | undefined, to: BlockId | undefined) => {
    if (!from || !to || from === to || !has(from) || !has(to)) return;
    const key = `${from}>${to}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ from, to });
  };

  // The hub is where the real work happens.
  const hub = first("backend", "gateway", "login", "ai", "payments");

  // Apps knock at the first door that exists.
  for (const app of ["web", "phone"] as const) add(app, first("login", "gateway", "backend"));
  add("partners", first("gateway", "login", "backend"));

  // Login hands people on to the gateway, or straight to the hub.
  add("login", first("gateway", "backend"));
  add("gateway", hub === "gateway" ? undefined : hub);

  // Services hang off the hub. With no backend, the gateway plays that role.
  const core = hub;
  if (core) {
    add(core, "ai");
    add(core, "payments");
    if (!has("jobs")) add(core, "notify");
    add(core, first("cache", "db"));
    add(core, "files");
    if (has("queue")) add(core, "queue");
    else add(core, "jobs");
  }

  // The assistant looks things up, the money lands in a database.
  add("ai", first("search", "db"));
  add("payments", "db");
  if (has("cache")) add("cache", "db");
  if (has("search") && has("db") && !has("ai")) add("db", "search");
  if (has("backend") && !has("cache")) add("backend", "db");
  else if (!has("backend") && core && core !== "db" && !has("cache")) add(core, "db");
  add("backend", "search");

  // Slow work: queue then jobs, jobs write results and send messages.
  add("queue", "jobs");
  add("jobs", "db");
  add("jobs", "notify");
  add("jobs", "files");

  // Analytics listens to the data (or the waiting line) and never blocks users.
  add(first("queue", "db"), "analytics");
  return out;
}

// -- Scale ------------------------------------------------------------------

export const MIN_USERS = 100;
export const MAX_USERS = 10_000_000;
const SLIDER_STEPS = 1000;
export const SLIDER_MAX = SLIDER_STEPS;

/** Slider position (0 to 1000) to a number of people, on a log scale. */
export function usersFromSlider(position: number): number {
  const t = Math.min(1, Math.max(0, position / SLIDER_STEPS));
  const raw = MIN_USERS * Math.pow(MAX_USERS / MIN_USERS, t);
  // Two significant figures, so the number looks friendly.
  const digits = Math.floor(Math.log10(raw));
  const unit = Math.pow(10, Math.max(0, digits - 1));
  return Math.min(MAX_USERS, Math.max(MIN_USERS, Math.round(raw / unit) * unit));
}

export function sliderFromUsers(users: number): number {
  const clamped = Math.min(MAX_USERS, Math.max(MIN_USERS, users));
  return Math.round((Math.log(clamped / MIN_USERS) / Math.log(MAX_USERS / MIN_USERS)) * SLIDER_STEPS);
}

/** "850", "12,000", "1.2 million". */
export function formatUsers(users: number): string {
  if (users >= 1_000_000) {
    const m = users / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(1).replace(/\.0$/, "")} million`;
  }
  return users.toLocaleString("en-US");
}

/** How many copies of the backend this many people call for (a rule of thumb). */
export function copiesFor(users: number): number {
  if (users >= 5_000_000) return 16;
  if (users >= 1_000_000) return 8;
  if (users >= 200_000) return 4;
  if (users >= 10_000) return 2;
  return 1;
}

/** At a million people the database also gets read-only copies. */
export function readCopiesFor(users: number): number {
  return users >= 1_000_000 ? 2 : 0;
}

// -- Priorities -------------------------------------------------------------

export type PriorityId = "cost" | "speed" | "uptime" | "privacy";

export const PRIORITIES: readonly { id: PriorityId; label: string; line: string }[] = [
  { id: "cost", label: "Low cost", line: "keep the running cost low" },
  { id: "speed", label: "Speed", line: "feel fast for every person" },
  { id: "uptime", label: "Never down", line: "keep working even when a part breaks" },
  { id: "privacy", label: "Privacy", line: "keep people's data private and minimal" },
];

// -- Ideas ------------------------------------------------------------------

export type Idea = {
  id: string;
  label: string;
  text: string;
  blocks: BlockId[];
  users: number;
  priorities: PriorityId[];
};

export const IDEAS: readonly Idea[] = [
  {
    id: "support",
    label: "Support chat for a charging app",
    text: "A support chat inside an electric car charging app",
    blocks: ["phone", "web", "login", "gateway", "backend", "ai", "db", "search", "cache"],
    users: 200_000,
    priorities: ["speed", "privacy"],
  },
  {
    id: "shop",
    label: "Online shop",
    text: "An online shop for handmade furniture",
    blocks: ["web", "phone", "login", "gateway", "backend", "payments", "notify", "db", "files", "search", "cache"],
    users: 50_000,
    priorities: ["uptime", "speed"],
  },
  {
    id: "booking",
    label: "Booking system",
    text: "A booking system for a chain of fitness studios",
    blocks: ["web", "phone", "login", "gateway", "backend", "payments", "jobs", "notify", "db", "queue"],
    users: 20_000,
    priorities: ["uptime", "cost"],
  },
  {
    id: "learning",
    label: "Learning platform",
    text: "A learning platform with video lessons and an AI tutor",
    blocks: ["web", "phone", "login", "gateway", "backend", "ai", "jobs", "db", "files", "search", "analytics"],
    users: 100_000,
    priorities: ["cost", "speed"],
  },
];

// -- Good to know -----------------------------------------------------------

export type Hint = { id: string; text: string };

export type TableState = {
  blocks: readonly BlockId[];
  users: number;
  priorities: readonly PriorityId[];
};

type HintRule = { id: string; when: (t: TableState, on: Set<BlockId>) => boolean; text: (t: TableState) => string };

// Ordered by how much it hurts to ignore them; the first two that match win.
const HINT_RULES: readonly HintRule[] = [
  {
    id: "pay-no-login",
    when: (_t, on) => on.has("payments") && !on.has("login"),
    text: () => "Payments without Login is risky: you would not know who is paying.",
  },
  {
    id: "no-db",
    when: (_t, on) => on.has("backend") && !on.has("db"),
    text: () => "The Backend has nowhere to keep anything. A Database is the usual home for it.",
  },
  {
    id: "ai-blind",
    when: (_t, on) => on.has("ai") && !on.has("search") && !on.has("db"),
    text: () => "An AI assistant with no Search or Database can only guess. Give it something to look things up in.",
  },
  {
    id: "partners-open",
    when: (_t, on) => on.has("partners") && !on.has("gateway") && !on.has("login"),
    text: () => "Partner systems need a front door. An API gateway lets you control who gets in.",
  },
  {
    id: "cache-saves-db",
    when: (t, on) => t.users >= 100_000 && on.has("db") && !on.has("cache"),
    text: () => "At this size a Cache saves your Database from answering the same question over and over.",
  },
  {
    id: "single-db",
    when: (t, on) => t.priorities.includes("uptime") && on.has("db") && t.users >= 10_000,
    text: () => "You chose Never down: a single Database is a single point of failure, so plan a spare copy.",
  },
  {
    id: "queue-no-jobs",
    when: (_t, on) => on.has("queue") && !on.has("jobs"),
    text: () => "A Message queue with no Background jobs means nobody picks up the waiting tasks.",
  },
  {
    id: "jobs-no-queue",
    when: (t, on) => on.has("jobs") && !on.has("queue") && t.users >= 100_000,
    text: () => "At this size, Background jobs work more safely with a Message queue in front of them.",
  },
  {
    id: "no-gateway",
    when: (t, on) =>
      t.users >= 10_000 && !on.has("gateway") && on.has("backend") && (on.has("web") || on.has("phone")),
    text: () => "Without an API gateway, every app talks to the Backend directly. That gets messy as you grow.",
  },
  {
    id: "privacy-analytics",
    when: (t, on) => t.priorities.includes("privacy") && on.has("analytics"),
    text: () => "You chose Privacy: let Analytics count events, not people's names or messages.",
  },
  {
    id: "cost-big",
    when: (t) => t.priorities.includes("cost") && t.users >= 1_000_000,
    text: () => "You chose Low cost at a million people: most of the bill will be the Backend copies and the Database.",
  },
];

/** At most two hints, computed from the table. Deterministic. */
export function goodToKnow(table: TableState): Hint[] {
  if (table.blocks.length === 0) return [];
  const on = new Set<BlockId>(table.blocks);
  const out: Hint[] = [];
  for (const rule of HINT_RULES) {
    if (out.length >= 2) break;
    if (rule.when(table, on)) out.push({ id: rule.id, text: rule.text(table) });
  }
  return out;
}

// -- The request ------------------------------------------------------------

export type RequestInput = {
  idea: string;
  blocks: readonly BlockId[];
  users: number;
  priorities: readonly PriorityId[];
};

export function composeArchitectRequest(input: RequestInput): string {
  const idea = input.idea.trim() || "my idea";
  const chosen = LAYERS.map((layer) => {
    const names = BLOCKS.filter((b) => b.layer === layer.id && input.blocks.includes(b.id)).map((b) => b.label);
    return names.length > 0 ? `- ${layer.label}: ${names.join(", ")}` : null;
  }).filter((l): l is string => l !== null);

  const lines: string[] = [`Design the system architecture for this idea: ${idea}.`, ""];
  if (chosen.length > 0) {
    lines.push("I would like to use these building blocks:", ...chosen, "");
  } else {
    lines.push("I have not picked any building blocks yet, so please choose the ones that fit.", "");
  }
  lines.push(`Expected use: about ${formatUsers(input.users)} people.`);
  const picked = PRIORITIES.filter((p) => input.priorities.includes(p.id));
  if (picked.length > 0) {
    lines.push(`What matters most: ${picked.map((p) => p.label).join(" and ")} (${picked.map((p) => p.line).join("; ")}).`);
  }
  lines.push(
    "",
    "Please answer with:",
    "1. A Mermaid flowchart in a ```mermaid code block (flowchart TD). Use short, plain labels. If you add a block I did not pick, say so in its label with (suggested).",
    "2. One or two plain sentences on why each part is there.",
    "3. The three main risks.",
    "4. What to build first, as a short numbered list.",
  );
  return lines.join("\n");
}

// -- Canvas positions ---------------------------------------------------------

export type Spot = { x: number; y: number };

/**
 * Where each chosen block stands on the canvas (percent of the picture).
 * One row per layer. A crowded row zigzags a little so the labels never
 * touch.
 */
export function blockPositions(selection: readonly BlockId[]): Record<string, Spot> {
  const links = autoLinks(selection);
  const rows = LAYERS.map((layer) =>
    BLOCKS.filter((b) => b.layer === layer.id && selection.includes(b.id)).map((b) => b.id),
  );
  const xs: Record<string, number> = {};
  const spread = (ids: BlockId[]) => {
    const from = ids.length <= 2 ? 30 : 16;
    const to = ids.length <= 2 ? 70 : 84;
    ids.forEach((id, i) => (xs[id] = ids.length === 1 ? 50 : from + ((to - from) * i) / (ids.length - 1)));
  };
  rows.forEach((ids) => spread(ids));

  // Order each row by where its neighbours stand, so links cross less. The
  // catalogue order breaks ties, so the picture is the same every time.
  for (let pass = 0; pass < 3; pass++) {
    rows.forEach((ids, r) => {
      // Short rows keep the catalogue order, which reads like the flow.
      if (ids.length < 4) return;
      const centre = (id: BlockId) => {
        const mates = links
          .filter((l) => (l.from === id || l.to === id) && !ids.includes(l.from === id ? l.to : l.from))
          .map((l) => xs[l.from === id ? l.to : l.from]);
        return mates.length ? mates.reduce((a, b) => a + b, 0) / mates.length : xs[id];
      };
      rows[r] = [...ids].sort((a, b) => centre(a) - centre(b) || ids.indexOf(a) - ids.indexOf(b));
      spread(rows[r]);
    });
  }

  const out: Record<string, Spot> = {};
  rows.forEach((ids, r) => {
    ids.forEach((id, i) => {
      const zig = ids.length >= 5 ? (i % 2 === 0 ? -4 : 4) : 0;
      out[id] = { x: Math.round(xs[id] * 10) / 10, y: LAYERS[r].y + zig };
    });
  });
  return out;
}

/** The table the bench starts with, and the exact request it would send. */
export const DEFAULT_ARCHITECT_STATE: RequestInput = {
  idea: IDEAS[0].text,
  blocks: normalizeSelection(IDEAS[0].blocks),
  users: IDEAS[0].users,
  priorities: IDEAS[0].priorities,
};

export function defaultArchitectRequest(): string {
  return composeArchitectRequest(DEFAULT_ARCHITECT_STATE);
}
