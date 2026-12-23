// Small helpers shared by the Workflows list and the builder, so "create a
// workflow" and "run it" behave the same everywhere. `runFailureMessage` is
// pure and unit tested (workflow-api.test.ts).
import { limitMessage } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";
import { remember } from "@/lib/trail";

/** One plain sentence for a failed Run. `detail` is the API's own message, if any. */
export function runFailureMessage(status: number | null, detail?: unknown): string {
  if (status === 429 || status === 503) {
    return "The free AI models are busy right now. Try again in a minute.";
  }
  if (status === 401 || status === 403) {
    return "Your session has expired. Reload the page and try again.";
  }
  if (status === 404) return "This workflow no longer exists. It may have been deleted.";
  if (status == null) {
    return "Couldn't reach the Fleet server. Check your connection and try again.";
  }
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  return `The run couldn't be started (error ${status}). Please try again.`;
}

export type RunResult = { ok: true; runId: string } | { ok: false; message: string };

/** POST /api/v1/workflows/{id}/run. On success the caller goes to /missions?run=<id>. */
export async function runWorkflow(workflowId: string, name: string): Promise<RunResult> {
  try {
    const res = await apiFetch(`/api/v1/workflows/${workflowId}/run`, { method: "POST" });
    if (res.status === 201) {
      const body: { run_id?: string } = await res.json().catch(() => ({}));
      if (body.run_id) {
        remember({ kind: "mission", id: body.run_id, title: name, href: `/missions?run=${body.run_id}` });
        return { ok: true, runId: body.run_id };
      }
      return {
        ok: false,
        message: runFailureMessage(res.status, "The server did not say which mission started."),
      };
    }
    const body = await res.json().catch(() => ({}));
    return {
      ok: false,
      // The per-visitor limit says how long to wait; anything else as before.
      message:
        limitMessage(res.status, body?.detail, res.headers.get("Retry-After")) ??
        runFailureMessage(res.status, body?.detail),
    };
  } catch {
    return { ok: false, message: runFailureMessage(null) };
  }
}

export type CreateResult = { ok: true; id: string } | { ok: false; message: string };

/** POST /api/v1/workflows. Resolves to the new id. */
export async function createWorkflow(payload: {
  name: string;
  description: string;
  graph: unknown;
}): Promise<CreateResult> {
  try {
    const res = await apiFetch("/api/v1/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const created: { id?: string } = await res.json().catch(() => ({}));
      if (created.id) return { ok: true, id: created.id };
    }
    return {
      ok: false,
      message:
        res.status === 429 || res.status === 503
          ? "The server is busy. Try again in a minute."
          : "Could not create the workflow. Please try again.",
    };
  } catch {
    return { ok: false, message: "Couldn't reach the Fleet server. Check your connection." };
  }
}

type CopyGraph = {
  nodes: { id: string; agent_slug?: string }[];
  edges: { source: string; target: string }[];
};

/** A short, order-independent fingerprint of a graph: step ids with their agents, plus the links. */
export function graphFingerprint(g: CopyGraph): string {
  const nodes = (g.nodes ?? []).map((n) => `${n.id}:${n.agent_slug ?? ""}`).sort();
  const edges = (g.edges ?? []).map((e) => `${e.source}>${e.target}`).sort();
  return JSON.stringify([nodes, edges]);
}

/**
 * Looks for an already saved copy of an example, so Open and Run reuse it
 * instead of piling up duplicates. A copy has the same name. The list rows
 * carry no graph, so when a saved graph is known for that row (`graphs`) it
 * must match too; a row whose graph is not known yet matches on name alone.
 * Returns the newest matching id (the list is newest first), or null.
 */
export function findExampleCopy(
  example: { name: string; graph: CopyGraph },
  saved: { id: string; name: string }[],
  graphs: Record<string, CopyGraph | undefined>,
): string | null {
  const want = graphFingerprint(example.graph);
  for (const w of saved) {
    if (w.name !== example.name) continue;
    const g = graphs[w.id];
    if (g && graphFingerprint(g) !== want) continue;
    return w.id;
  }
  return null;
}
