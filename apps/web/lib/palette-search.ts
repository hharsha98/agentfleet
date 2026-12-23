// The search window (Cmd K). People rarely type the name on the button:
// "kanban" means Missions, "upload" means Documents. Pure logic, no React.
import type { RoomId } from "./rooms";

/** Other words people use for a room, lower case. Never the name of another room. */
export const ROOM_WORDS: Record<RoomId, readonly string[]> = {
  home: ["start", "overview", "dashboard", "map"],
  chat: ["talk", "message", "conversation", "question"],
  missions: ["kanban", "board", "tasks", "project", "goal", "approval", "report"],
  workflows: ["pipeline", "flow", "canvas", "steps", "chain"],
  automations: ["schedule", "cron", "webhook", "trigger", "timer", "calendar", "doorbell"],
  voice: ["microphone", "speak", "speech", "audio"],
  agents: ["builder", "team", "bots", "specialists"],
  templates: ["ready-made", "gallery", "examples", "starter"],
  documents: ["upload", "files", "pdf", "knowledge", "rag", "notes", "library", "web page"],
  playground: ["compare", "duel", "models", "prompt", "versus"],
  lab: ["improve", "self-improving", "learning", "training", "playbook", "coach"],
  evals: ["test", "exam", "quality", "scores", "marks", "benchmark", "red team"],
  guardrails: ["security", "safety", "attack", "injection", "jailbreak", "trick"],
  usage: ["cost", "budget", "tokens", "spending", "money", "limits", "allowance"],
  changelog: ["whats new", "news", "updates", "release", "version"],
};

export type Findable = { label: string; hint: string; words?: readonly string[] };

function rankWord(entry: Findable, typed: string): number {
  const label = entry.label.toLowerCase();
  if (label.startsWith(typed)) return 0;
  if (label.includes(typed)) return 1;
  // Other words count from the third letter on: one letter would match half the list.
  if (typed.length > 2 && entry.words?.some((w) => w.startsWith(typed) || w.split(/[\s-]/).some((part) => part.startsWith(typed)))) return 2;
  return entry.hint.toLowerCase().includes(typed) ? 3 : -1;
}

/** How well an entry fits what was typed: 0 is best, -1 is not at all. With several words, each one has to fit. */
export function rankEntry(entry: Findable, query: string): number {
  const typed = query.trim().toLowerCase();
  if (!typed) return 0;
  const whole = rankWord(entry, typed);
  const words = typed.split(/\s+/);
  if (whole >= 0 || words.length === 1) return whole;
  const each = words.map((w) => rankWord(entry, w));
  return each.includes(-1) ? -1 : Math.max(...each);
}
