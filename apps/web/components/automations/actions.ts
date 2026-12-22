import { failureText, runIdFrom } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import type { ScheduledRun, WebhookCreated } from "./types";

export type StartResult = { ok: true; runId: string } | { ok: false; message: string };

async function start(path: string, body?: unknown): Promise<StartResult> {
  try {
    const res = await apiFetch(path, {
      method: "POST",
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!res.ok) return { ok: false, message: await failureText(res, "Could not start the mission") };
    const runId = runIdFrom(await res.json().catch(() => null));
    if (!runId) return { ok: false, message: "The mission started, but the server sent no link to it. Check the Missions page." };
    return { ok: true, runId };
  } catch {
    return { ok: false, message: "Could not reach the server. Check your connection and try again." };
  }
}

/** POST /api/v1/schedules/{id}/run: starts the schedule's mission right now. */
export function runScheduleNow(id: string): Promise<StartResult> {
  return start(`/api/v1/schedules/${encodeURIComponent(id)}/run`);
}

/** POST /api/v1/webhooks/{id}/test: fires the webhook as its owner with an optional sample payload. */
export function sendWebhookTest(id: string, payload: string): Promise<StartResult> {
  const text = payload.trim();
  return start(`/api/v1/webhooks/${encodeURIComponent(id)}/test`, text ? { payload: text } : {});
}

export type Done<T> = { ok: true; value: T } | { ok: false; message: string };

const OFFLINE = "Could not reach the server. Check your connection and try again.";

async function send<T>(path: string, method: string, body: unknown, fallback: string): Promise<Done<T | null>> {
  try {
    const res = await apiFetch(path, {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    if (!res.ok) return { ok: false, message: await failureText(res, fallback) };
    const value = res.status === 204 ? null : ((await res.json().catch(() => null)) as T | null);
    return { ok: true, value };
  } catch {
    return { ok: false, message: OFFLINE };
  }
}

export type ScheduleInput = { name: string; goal: string; cron: string };

/** POST /api/v1/schedules, or PATCH when `id` is given. */
export function saveSchedule(input: ScheduleInput, id?: string): Promise<Done<ScheduledRun | null>> {
  return id
    ? send<ScheduledRun>(`/api/v1/schedules/${encodeURIComponent(id)}`, "PATCH", input, "Could not save the job")
    : send<ScheduledRun>("/api/v1/schedules", "POST", input, "Could not switch the job on");
}

export function setScheduleEnabled(id: string, enabled: boolean): Promise<Done<ScheduledRun | null>> {
  return send<ScheduledRun>(`/api/v1/schedules/${encodeURIComponent(id)}`, "PATCH", { enabled }, "Could not change the job");
}

export function deleteSchedule(id: string): Promise<Done<null>> {
  return send<null>(`/api/v1/schedules/${encodeURIComponent(id)}`, "DELETE", undefined, "Could not delete the job") as Promise<Done<null>>;
}

export function createWebhook(input: { name: string; goal_template: string }): Promise<Done<WebhookCreated | null>> {
  return send<WebhookCreated>("/api/v1/webhooks", "POST", input, "Could not create the doorbell");
}

export function deleteWebhook(id: string): Promise<Done<null>> {
  return send<null>(`/api/v1/webhooks/${encodeURIComponent(id)}`, "DELETE", undefined, "Could not delete the doorbell") as Promise<Done<null>>;
}
