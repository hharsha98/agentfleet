export type ScheduledRun = {
  id: string;
  name: string;
  goal: string;
  cron: string;
  enabled: boolean;
  last_run_at: string | null;
  next_run_at?: string | null;
  created_at: string;
};

export type Webhook = {
  id: string;
  name: string;
  goal_template: string;
  secret_prefix: string;
  last_triggered_at: string | null;
  created_at: string;
};

export type WebhookCreated = Webhook & { trigger_path: string; secret: string };

/** Keeps only list items that look like what we need, so odd data never crashes the page. */
export function cleanSchedules(data: unknown): ScheduledRun[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x): x is ScheduledRun => !!x && typeof x.id === "string" && typeof x.cron === "string")
    .map((x) => ({
      ...x,
      name: typeof x.name === "string" ? x.name : "Automation",
      goal: typeof x.goal === "string" ? x.goal : "",
      enabled: x.enabled !== false,
    }));
}

export function cleanWebhooks(data: unknown): Webhook[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x): x is Webhook => !!x && typeof x.id === "string")
    .map((x) => ({
      ...x,
      name: typeof x.name === "string" ? x.name : "Webhook",
      goal_template: typeof x.goal_template === "string" ? x.goal_template : "",
      secret_prefix: typeof x.secret_prefix === "string" ? x.secret_prefix : "",
    }));
}
