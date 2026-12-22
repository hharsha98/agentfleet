// The fifteen rooms of the app: one list that the navigation, the command
// palette, the room headers and the tour all read. Titles, second lines and
// colours are the ones in the design notes; change them here and every place
// follows.
import type { Hue, IconName } from "@/components/landing/icons";

export type RoomId =
  | "home"
  | "chat"
  | "missions"
  | "workflows"
  | "automations"
  | "voice"
  | "agents"
  | "templates"
  | "documents"
  | "playground"
  | "lab"
  | "evals"
  | "guardrails"
  | "usage"
  | "changelog";

export type RoomGroupId = "work" | "build" | "trust" | "other";

export type RoomInfo = {
  id: RoomId;
  href: string;
  label: string;
  hue: Hue | "accent";
  icon: IconName;
  group: RoomGroupId;
  title: string;
  /** The softer second line of the title, drawn in the room's colour. */
  soft?: string;
  /** One short sentence for menus (60 characters at most). */
  blurb: string;
};

export const ROOMS: readonly RoomInfo[] = [
  {
    id: "home",
    href: "/home",
    label: "Home",
    hue: "accent",
    icon: "home",
    group: "other",
    title: "What should the fleet do today?",
    blurb: "Start here and pick a job",
  },
  {
    id: "chat",
    href: "/chat",
    label: "Chat",
    hue: "blue",
    icon: "chat",
    group: "work",
    title: "Talk to an agent.",
    soft: "Ask anything, see every step.",
    blurb: "Ask an agent and watch it think",
  },
  {
    id: "missions",
    href: "/missions",
    label: "Missions",
    hue: "violet",
    icon: "rocket",
    group: "work",
    title: "Give the fleet a goal.",
    soft: "Watch it get done.",
    blurb: "A team of agents works on your goal",
  },
  {
    id: "workflows",
    href: "/workflows",
    label: "Workflows",
    hue: "cyan",
    icon: "workflow",
    group: "work",
    title: "Chain agents together.",
    soft: "Run the chain in one click.",
    blurb: "Link agents into one repeatable job",
  },
  {
    id: "automations",
    href: "/automations",
    label: "Automations",
    hue: "amber",
    icon: "clock",
    group: "work",
    title: "Let agents work without you.",
    soft: "On a schedule, or when something happens.",
    blurb: "Jobs that run on their own",
  },
  {
    id: "voice",
    href: "/voice",
    label: "Voice",
    hue: "green",
    icon: "mic",
    group: "work",
    title: "Say it out loud.",
    soft: "An agent answers.",
    blurb: "Talk to an agent and hear it reply",
  },
  {
    id: "agents",
    href: "/agents",
    label: "Agents",
    hue: "amber",
    icon: "bot",
    group: "build",
    title: "Meet your agents.",
    soft: "Pick one and give it a job.",
    blurb: "See who is on the team and what they do",
  },
  {
    id: "templates",
    href: "/templates",
    label: "Templates",
    hue: "green",
    icon: "blocks",
    group: "build",
    title: "Add a ready-made agent.",
    soft: "One click, then make it yours.",
    blurb: "Ready-made agents to add in one click",
  },
  {
    id: "documents",
    href: "/documents",
    label: "Documents",
    hue: "cyan",
    icon: "file-text",
    group: "build",
    title: "Give your agents something to read.",
    soft: "They answer from your files.",
    blurb: "Files your agents can read and quote",
  },
  {
    id: "playground",
    href: "/playground",
    label: "Playground",
    hue: "blue",
    icon: "scale",
    group: "build",
    title: "Put two models head to head.",
    soft: "Same task, side by side.",
    blurb: "Compare two AI models on one task",
  },
  {
    id: "lab",
    href: "/lab",
    label: "Lab",
    hue: "violet",
    icon: "flask",
    group: "trust",
    title: "Watch an agent improve itself.",
    soft: "Try, get marked, learn, repeat.",
    blurb: "An agent tries, gets marked and improves",
  },
  {
    id: "evals",
    href: "/evals",
    label: "Evals",
    hue: "green",
    icon: "list-checks",
    group: "trust",
    title: "Give your agents an exam.",
    soft: "See what passes before others do.",
    blurb: "Test your agents with a set of questions",
  },
  {
    id: "guardrails",
    href: "/guardrails",
    label: "Guardrails",
    hue: "red",
    icon: "shield",
    group: "trust",
    title: "Try to trick an agent.",
    soft: "See what the guard catches.",
    blurb: "Try to get past the safety checks",
  },
  {
    id: "usage",
    href: "/usage",
    label: "Usage",
    hue: "blue",
    icon: "gauge",
    group: "trust",
    title: "See what your agents use.",
    soft: "Tokens, cost and daily limits.",
    blurb: "What your agents use, and what is left",
  },
  {
    id: "changelog",
    href: "/changelog",
    label: "What's new",
    hue: "violet",
    icon: "history",
    group: "other",
    title: "What's new.",
    blurb: "The latest changes to the app",
  },
];

export const ROOM_GROUPS: readonly {
  id: Exclude<RoomGroupId, "other">;
  label: string;
}[] = [
  { id: "work", label: "Put agents to work" },
  { id: "build", label: "Build your fleet" },
  { id: "trust", label: "Check and trust" },
];

/** The room a pathname belongs to ("/agents/orchestrator" is the Agents room). */
export function roomByHref(pathname: string): RoomInfo | undefined {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return ROOMS.find((r) => clean === r.href || clean.startsWith(`${r.href}/`));
}

export function roomById(id: RoomId): RoomInfo {
  const room = ROOMS.find((r) => r.id === id);
  if (!room) throw new Error(`Unknown room: ${id}`);
  return room;
}

/** The CSS hue class that sets `--room` for a room. */
export const HUE_CLASS: Record<Hue | "accent", string> = {
  accent: "room-hue-accent",
  blue: "room-hue-blue",
  violet: "room-hue-violet",
  cyan: "room-hue-cyan",
  amber: "room-hue-amber",
  green: "room-hue-green",
  red: "room-hue-red",
};
