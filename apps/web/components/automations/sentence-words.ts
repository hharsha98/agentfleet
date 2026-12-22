// Words for the sentence builder. Pure, so they can be tested.

import { DAY_NAMES, ordinal, sortedDays, type Sentence } from "./cron-sentence";

export const TASK_IDEAS = [
  { title: "AI news digest", text: "Read the AI news and write 5 bullet points" },
  { title: "Urgent tickets", text: "Check open support tickets and flag the urgent ones" },
  { title: "Weekly status", text: "Write a short status update from this week's missions" },
  { title: "Document changes", text: "Summarize what changed in my documents this week" },
  { title: "Post ideas", text: "Draft three post ideas about what the fleet did today" },
  { title: "Rival watch", text: "Look up what two competitors changed this week" },
];

/** The words that sit inside the "when" blank. */
export function whenWords(s: Sentence): string {
  switch (s.cadence) {
    case "daily":
      return "Every day";
    case "weekdays":
      return "Every weekday";
    case "hourly":
      return "Every hour";
    case "monthly":
      return `On the ${ordinal(s.dayOfMonth)} of the month`;
    case "weekly": {
      const days = sortedDays(s.days.length ? s.days : [1]);
      const names = days.map((d) => DAY_NAMES[d]);
      if (names.length === 1) return `Every ${names[0]}`;
      return `Every ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
    }
  }
}
