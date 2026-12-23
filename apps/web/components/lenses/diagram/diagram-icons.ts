// Picks an icon and a colour for a diagram box from the words in its label,
// so "Redis cache" gets a lightning bolt and "Postgres" gets a database.
// First matching rule wins, so more specific words come first.

import type { Hue, IconName } from "@/components/landing/icons";

import type { Shape } from "./parse-mermaid";

export type Tone = Hue | "grey";
export type Look = { icon: IconName; tone: Tone };

const RULES: { re: RegExp; look: Look }[] = [
  { re: /\b(risks?|threats?|attack\w*|failure|outage)\b/i, look: { icon: "alert-triangle", tone: "grey" } },
  { re: /\b(external|third[- ]party|vendors?)\b/i, look: { icon: "plug", tone: "grey" } },
  { re: /\b(queue|kafka|rabbit\w*|sqs|pub\s?sub|event\s?bus|stream|broker|topic)\b/i, look: { icon: "inbox", tone: "amber" } },
  { re: /\b(cache|redis|memcache\w*|cdn)\b/i, look: { icon: "zap", tone: "amber" } },
  { re: /\b(search|elastic\w*|opensearch|index|vector|embedding\w*)\b/i, look: { icon: "search", tone: "cyan" } },
  { re: /\b(file|files|blob|bucket|s3|object\s?store|storage|media|upload\w*)\b/i, look: { icon: "folder", tone: "cyan" } },
  { re: /\b(database|db|sql|postgres\w*|mysql|mongo\w*|dynamo\w*|datastore|data\s?store|warehouse|ledger)\b/i, look: { icon: "database", tone: "cyan" } },
  { re: /\b(analytics?|metrics?|dashboard|reporting|bi)\b/i, look: { icon: "chart-column", tone: "cyan" } },
  { re: /\b(ai|llm|gpt|model|assistant|agent|bot|chatbot|ml|rag|copilot)\b/i, look: { icon: "bot", tone: "violet" } },
  { re: /\b(payments?|billing|stripe|checkout|invoic\w*|wallet)\b/i, look: { icon: "credit-card", tone: "violet" } },
  { re: /\b(notifications?|push|sms|alerts?|email|emails|mail)\b/i, look: { icon: "bell", tone: "violet" } },
  { re: /\b(jobs?|workers?|cron|schedul\w*|batch|tasks?)\b/i, look: { icon: "clock", tone: "violet" } },
  { re: /\b(login|auth\w*|oauth|sso|identity|iam|keycloak|sessions?)\b/i, look: { icon: "key", tone: "blue" } },
  { re: /\b(gateway|proxy|load\s?balancer|ingress|router|api|rest|graphql|edge)\b/i, look: { icon: "network", tone: "blue" } },
  { re: /\b(firewall|waf|security|guard\w*|shield)\b/i, look: { icon: "shield", tone: "blue" } },
  { re: /\b(partners?|external|third[- ]party|vendors?|erp|crm|webhooks?|integration\w*)\b/i, look: { icon: "plug", tone: "green" } },
  { re: /\b(mobile|phone|ios|android|smartphone)\b/i, look: { icon: "smartphone", tone: "green" } },
  { re: /\b(web|website|browser|frontend|front-end|ui|spa|portal)\b/i, look: { icon: "globe", tone: "green" } },
  { re: /\b(users?|customers?|clients?|drivers?|people|visitors?|admins?|staff|students?|guests?)\b/i, look: { icon: "user", tone: "green" } },
  { re: /\b(logs?|logging|audit)\b/i, look: { icon: "scroll-text", tone: "amber" } },
  { re: /\b(monitor\w*|observab\w*|tracing|alerting)\b/i, look: { icon: "activity", tone: "amber" } },
  { re: /\b(backend|back-end|service|services|server|compute|lambda|functions?|containers?|kubernetes|k8s|microservices?|app|application|core|orchestrat\w*)\b/i, look: { icon: "server", tone: "violet" } },
];

export function lookFor(label: string, shape: Shape = "rect"): Look {
  const text = label.replace(/\(suggested\)/gi, "");
  for (const rule of RULES) if (rule.re.test(text)) return rule.look;
  if (shape === "cylinder") return { icon: "database", tone: "cyan" };
  if (shape === "diamond") return { icon: "scale", tone: "amber" };
  if (shape === "circle") return { icon: "user", tone: "green" };
  return { icon: "blocks", tone: "violet" };
}

/** Plain colours for the downloaded picture (it has no access to the page's CSS). */
export const HUE_HEX: Record<Tone, string> = {
  grey: "#9a9aa6",
  blue: "#5b8def",
  violet: "#8b7ff0",
  cyan: "#4dc9c9",
  amber: "#e2a94d",
  green: "#4dbb87",
  red: "#e2685e",
};
