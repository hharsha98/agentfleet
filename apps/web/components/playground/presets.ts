import type { Hue, IconName } from "@/components/landing/icons";

export type PlaygroundPreset = {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  hue: Hue;
  system: string;
  message: string;
};

// Small, safe tasks that finish fast and make differences between models easy to see.
export const PRESETS: PlaygroundPreset[] = [
  {
    id: "summarize",
    title: "Summarize a paragraph",
    description: "Squeeze a paragraph into two sentences.",
    icon: "file-text",
    hue: "blue",
    system: "You are a careful editor. Summarize the text in exactly two sentences.",
    message:
      "Summarize this: Electric vehicle sales in Europe grew again last year, led by compact cars under 35,000 euros. Charging networks added thousands of fast chargers, but drivers still report broken units and unclear prices. Analysts expect prices to fall further as battery costs drop and more models arrive.",
  },
  {
    id: "json",
    title: "Extract JSON from an email",
    description: "Pull names, dates and amounts into clean data.",
    icon: "code",
    hue: "green",
    system: "Reply with valid JSON only. No extra words.",
    message:
      'Extract {"customer": string, "order_id": string, "problem": string, "refund_eur": number} from this email: "Hi, this is Maria Keller. My order 48213 arrived with a cracked screen. Please refund the 129.90 euros I paid. Thanks!"',
  },
  {
    id: "beginner",
    title: "Explain like I'm new",
    description: "A plain answer with no jargon.",
    icon: "sparkle",
    hue: "violet",
    system: "Explain things simply, with no jargon and one everyday example.",
    message: "Explain what an API is.",
  },
  {
    id: "blurb",
    title: "Write a product blurb",
    description: "Short, warm marketing copy.",
    icon: "wand",
    hue: "amber",
    system: "You write short, honest product copy. No hype words.",
    message: "Write a 40-word blurb for a reusable water bottle that keeps drinks cold for 24 hours.",
  },
  {
    id: "polite",
    title: "Reply to an angry customer",
    description: "See how each model handles tone.",
    icon: "mail",
    hue: "cyan",
    system: "You are a calm support agent. Apologize once, then fix the problem. Keep it under 80 words.",
    message: 'Write a reply to this message: "My delivery is 5 days late and nobody answers the phone. This is unacceptable."',
  },
];
