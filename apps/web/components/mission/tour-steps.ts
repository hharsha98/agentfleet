import type { TourStep } from "@/components/room";

export const TOUR: TourStep[] = [
  { target: "composer", title: "Say what you want done", body: "Type a goal in your own words, or fill in the blanks of a recipe." },
  { target: "team", title: "Your likely team", body: "These are the agents that will probably take part. The planner makes the final choice." },
  { target: "quick", title: "One click is enough", body: "Pick a ready-made mission and it starts at once." },
  { target: "recorded", title: "Watch one first", body: "A finished mission plays out on the real board, so you see how it works before you start." },
];
