import type { Hue, IconName } from "@/components/landing/icons";

export type DuelTask = {
  id: string;
  title: string;
  /** One short line on the card. */
  blurb: string;
  icon: IconName;
  hue: Hue;
  message: string;
  /** Optional instructions both models get. */
  system: string;
};

// Small, safe tasks that finish fast and make the differences between models easy to see.
export const TASKS: DuelTask[] = [
  {
    id: "explain",
    title: "Explain simply",
    blurb: "Teach it to a ten-year-old.",
    icon: "sparkle",
    hue: "violet",
    message: "Explain how a refrigerator keeps food cold, as if I am ten years old.",
    system: "",
  },
  {
    id: "haiku",
    title: "Write a haiku",
    blurb: "Three short lines, 5-7-5.",
    icon: "pencil",
    hue: "amber",
    message: "Write a haiku about a rainy Monday morning.",
    system: "",
  },
  {
    id: "mistake",
    title: "Find the mistake",
    blurb: "Spot what is wrong and fix it.",
    icon: "search",
    hue: "red",
    message: "Find the mistake in this sentence and fix it: \"A triangle has four sides, so three triangles have twelve sides in total.\"",
    system: "",
  },
  {
    id: "summarise",
    title: "Summarise",
    blurb: "Two sentences, nothing more.",
    icon: "file-text",
    hue: "blue",
    message:
      "Summarise this in two sentences: Electric car sales grew again last year, led by small cars under 35,000 euros. Charging networks added thousands of fast chargers, but drivers still report broken units and unclear prices. Analysts expect prices to fall further as batteries get cheaper and more models arrive.",
    system: "",
  },
  {
    id: "riddle",
    title: "Solve a riddle",
    blurb: "Think it through, then answer.",
    icon: "target",
    hue: "cyan",
    message: "Solve this riddle and show your thinking: what has keys but cannot open locks?",
    system: "",
  },
  {
    id: "german",
    title: "Translate to German",
    blurb: "Polite and natural.",
    icon: "globe",
    hue: "green",
    message: "Translate to German: \"Could you please send me the invoice by Friday? Thank you for your help.\"",
    system: "",
  },
];
