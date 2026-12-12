import { failureText, runIdFrom } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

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
