"use client";

// Every backend call the agent builder makes, in one place. Same endpoints and
// fields the old single-file page used. Each call returns a small result
// object instead of throwing, so a screen can show a plain message.
import { useCallback, useEffect, useState } from "react";

import { limitMessage } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import {
  parseAgent,
  parseAgents,
  parseKeys,
  parseRedTeam,
  parseStringList,
  parseVersions,
  type Agent,
  type McpServer,
} from "./builder-logic";

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | null; detail?: string; retryAfter?: string | null };

function detailOf(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const d = (body as { detail?: unknown }).detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d) && d.length > 0) {
    const first = d[0] as { msg?: unknown } | undefined;
    if (first && typeof first.msg === "string") return first.msg;
  }
  return undefined;
}

async function call<T>(
  path: string,
  init: RequestInit | undefined,
  parse: (body: unknown) => T,
): Promise<ApiResult<T>> {
  try {
    const res = await apiFetch(path, init);
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        detail: detailOf(body),
        retryAfter: res.headers.get("Retry-After"),
      };
    }
    return { ok: true, status: res.status, data: parse(body) };
  } catch {
    return { ok: false, status: null };
  }
}

const JSON_HEADERS = { "Content-Type": "application/json" };

/** A plain sentence for a failed call. */
export function failureText(
  result: { status: number | null; detail?: string; retryAfter?: string | null },
  fallback: string,
): string {
  if (result.status === null) return "We could not reach the server. Check your connection and try again.";
  // The per-visitor limit (e.g. Red-team) says how long to wait, not "busy".
  const limited = limitMessage(result.status, result.detail, result.retryAfter);
  if (limited) return limited;
  if (result.status === 429 || result.status === 503) return "The server is busy. Try again in a minute.";
  if (result.status === 401) return "Your sign-in has expired. Reload the page and sign in again.";
  return result.detail ?? fallback;
}

export type AgentPayload = {
  name: string;
  description: string;
  system_prompt: string;
  model: string;
  temperature: number;
  tools: string[];
  mcp_servers: McpServer[];
};

export function createAgent(payload: AgentPayload & { slug: string }) {
  return call(
    "/api/v1/agents",
    { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(payload) },
    (b) => parseAgent(b),
  );
}

export function updateAgent(id: string, payload: AgentPayload) {
  return call(
    `/api/v1/agents/${id}`,
    { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify(payload) },
    (b) => parseAgent(b),
  );
}

export function deleteAgent(id: string) {
  return call(`/api/v1/agents/${id}`, { method: "DELETE" }, () => null);
}

export function listKeys(agentId: string) {
  return call(`/api/v1/agents/${agentId}/keys`, undefined, parseKeys);
}

export function createKey(agentId: string, name: string) {
  return call(
    `/api/v1/agents/${agentId}/keys`,
    { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name: name.trim() || "default" }) },
    (b) => {
      const key = (b as { key?: unknown } | null)?.key;
      return typeof key === "string" ? key : "";
    },
  );
}

export function revokeKey(agentId: string, keyId: string) {
  return call(`/api/v1/agents/${agentId}/keys/${keyId}`, { method: "DELETE" }, () => null);
}

export function runRedTeam(agentId: string) {
  return call(`/api/v1/agents/${agentId}/evals/red-team`, { method: "POST" }, parseRedTeam);
}

export function listVersions(agentId: string) {
  return call(`/api/v1/agents/${agentId}/versions`, undefined, parseVersions);
}

export function publishVersion(agentId: string, note: string) {
  return call(
    `/api/v1/agents/${agentId}/publish`,
    { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ note: note.trim() }) },
    () => null,
  );
}

export function rollbackVersion(agentId: string, versionId: string) {
  return call(`/api/v1/agents/${agentId}/versions/${versionId}/rollback`, { method: "POST" }, () => null);
}

/** Model ids the server offers for pinning. Empty on any problem. */
export async function listModels(): Promise<string[]> {
  const r = await call("/api/v1/playground/models", undefined, (b) =>
    parseStringList((b as { models?: unknown } | null)?.models),
  );
  return r.ok ? r.data : [];
}

// ------------------------------------------------------------------- the list

export function useAgents() {
  const [agents, setAgents] = useState<Agent[]>([]);
  // X-Total-Count from GET /agents: the list is page-limited, this is the real total.
  const [total, setTotal] = useState<number | null>(null);
  const [toolNames, setToolNames] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [agentsRes, toolsRes] = await Promise.all([apiFetch("/api/v1/agents"), apiFetch("/api/v1/agents/tools")]);
      if (agentsRes.ok) {
        setAgents(parseAgents(await agentsRes.json().catch(() => [])));
        const header = agentsRes.headers.get("X-Total-Count");
        const n = header ? Number(header) : NaN;
        setTotal(Number.isFinite(n) ? n : null);
      }
      if (toolsRes.ok) setToolNames(parseStringList(await toolsRes.json().catch(() => [])));
      setFailed(!agentsRes.ok || !toolsRes.ok);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // refresh() only sets state after awaiting the network, so this is the
    // ordinary fetch-on-mount idiom, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  return { agents, total, toolNames, failed, loading, refresh };
}
