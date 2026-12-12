// One-click example missions for the guided start on /missions. The agent
// slugs are the ones the Orchestrator is most likely to pick for each goal —
// a hint for the reader, not a promise.
export type MissionPreset = {
  id: string;
  title: string;
  goal: string;
  agents: string[];
  eta: string;
};

export const MISSION_PRESETS: MissionPreset[] = [
  {
    id: "frameworks",
    title: "Compare agent frameworks",
    goal: "Compare the three most popular open-source multi-agent frameworks and write a one-page recommendation for a small team",
    agents: ["deep-research", "web-navigator", "creative-writer"],
    eta: "about 1–2 min",
  },
  {
    id: "langgraph-videos",
    title: "A one-week LangGraph study plan",
    goal: "Find 3 good YouTube videos to learn LangGraph and turn them into a one-week study plan",
    agents: ["youtube-research", "deep-research", "creative-writer"],
    eta: "about 1–2 min",
  },
  {
    id: "ev-charging",
    title: "Map EV-charging networks",
    goal: "Map the top 5 EV-charging networks in Germany and summarise how they differ",
    agents: ["market-intelligence", "web-navigator", "deep-research"],
    eta: "about 1–3 min",
  },
  {
    id: "support-assistant",
    title: "Design a support assistant",
    goal: "Design the architecture for a customer-support AI assistant with a human approval step",
    agents: ["system-architect", "creative-writer"],
    eta: "about 1–2 min",
  },
];

/** A preset to suggest next that is not the goal that just ran. */
export function nextPreset(currentGoal: string): MissionPreset {
  const norm = currentGoal.trim().toLowerCase();
  return MISSION_PRESETS.find((p) => p.goal.toLowerCase() !== norm) ?? MISSION_PRESETS[0];
}
