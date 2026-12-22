// Words and numbers the front page shows, kept in one place so they can be
// checked in a test and updated without hunting through the sections.
// Pure data, no React.

import { ROOMS, type RoomId, type RoomInfo } from "@/lib/rooms";

const WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen", "twenty",
];

/** 13 -> "thirteen". Above twenty the digits are fine. */
export function numberWord(n: number): string {
  return WORDS[n] ?? String(n);
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The agents the app ships with (apps/api/scripts/seed_agents.py). */
export const AGENT_COUNT = 17;

/** Rooms the visitor can walk into from the front page: all but Home and What's new. */
export const PICKER_ROOMS: readonly RoomInfo[] = ROOMS.filter(
  (r) => r.id !== "home" && r.id !== "changelog",
);

/**
 * The five numbers under the hero. Change them here and nowhere else.
 * Tests: 604 on the server side (pytest), 42 click-through tests (Playwright). Count them again when tests are added.
 */
export const STATS: readonly { value: string; label: string }[] = [
  { value: String(AGENT_COUNT), label: "agents, each good at one job" },
  { value: String(PICKER_ROOMS.length), label: "rooms, each for one kind of work" },
  { value: "2", label: "agent engines: LangGraph and Pydantic AI" },
  { value: "604", label: "tests on the server side" },
  { value: "42", label: "click-through tests in a real browser" },
];

export type PickerRoomId = Exclude<RoomId, "home" | "changelog">;

/** One honest thing to do in each room, taken from what the real page offers. */
export const ROOM_EXAMPLES: Record<PickerRoomId, string> = {
  chat: "Ask an agent a question and watch each step it takes.",
  missions: "Type a goal and watch a team of agents work through it.",
  workflows: "Link agents so one result feeds the next, then run it again.",
  automations: "Pick a time and say what to do, like every Monday.",
  voice: "Press the orb, say what you need and hear the answer.",
  agents: "Meet the specialists and give one of them a job.",
  templates: "Add a ready-made agent in one click, then change it.",
  documents: "Add a PDF or a web address, then ask it a question.",
  playground: "Give two models the same task and see who does it better.",
  lab: "Watch a coach rewrite instructions, then decide if you keep them.",
  evals: "Pick an agent, set questions and see which ones it gets right.",
  guardrails: "Write a message an attacker might send and see the guard react.",
  usage: "See what each agent used today and what is left.",
};

/** The title of the room picker, with the number worked out from the room list. */
export function pickerTitle(count = PICKER_ROOMS.length): string {
  return `${capitalize(numberWord(count))} rooms. Something is running in each.`;
}

/** Says what the app means by a room, right where the word first matters. */
export const PICKER_TAGLINE = "A room is a page for one kind of work. Point at one to see what happens there, then walk in.";

/** The quiet line under the orbit. */
export function orbitCaption(
  shown: number,
  active: { name: string; line: string } | null,
  total = AGENT_COUNT,
): string {
  if (active) return `${active.name}. ${active.line}.`;
  return `${capitalize(numberWord(shown))} of the ${numberWord(total)} specialists. Point at one to meet it.`;
}
