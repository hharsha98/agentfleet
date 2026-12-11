import { apiFetch } from "@/lib/api";

import {
  parseSearchResponse,
  requestErrorMessage,
  type SearchResult,
} from "./logic";

export type Doc = {
  id: string;
  filename: string;
  size_bytes: number;
  status: string;
  created_at: string;
};

export type Result<T> = { ok: true; value: T } | { ok: false; status: number | null; message: string };

async function readDetail(res: Response): Promise<unknown> {
  try {
    const body = await res.json();
    return body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  } catch {
    return undefined;
  }
}

function toDoc(raw: unknown): Doc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string") return null;
  return {
    id: d.id,
    filename: typeof d.filename === "string" ? d.filename : "Unnamed file",
    size_bytes: typeof d.size_bytes === "number" ? d.size_bytes : 0,
    status: typeof d.status === "string" ? d.status : "ready",
    created_at: typeof d.created_at === "string" ? d.created_at : new Date(0).toISOString(),
  };
}

export async function listDocuments(): Promise<Result<{ docs: Doc[]; total: number | null }>> {
  try {
    const res = await apiFetch("/api/v1/documents?limit=200");
    if (!res.ok) {
      return { ok: false, status: res.status, message: requestErrorMessage(res.status, await readDetail(res)) };
    }
    const body: unknown = await res.json();
    const docs = (Array.isArray(body) ? body : []).map(toDoc).filter((d): d is Doc => d !== null);
    const header = res.headers.get("X-Total-Count");
    const total = header !== null && header !== "" && Number.isFinite(Number(header)) ? Number(header) : null;
    return { ok: true, value: { docs, total } };
  } catch {
    return { ok: false, status: null, message: requestErrorMessage(null) };
  }
}

export async function uploadDocument(file: File): Promise<Result<{ filename: string; chunks: number }>> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await apiFetch("/api/v1/documents", { method: "POST", body: form });
    if (!res.ok) {
      return { ok: false, status: res.status, message: requestErrorMessage(res.status, await readDetail(res)) };
    }
    const body = (await res.json()) as { filename?: unknown; chunks?: unknown };
    return {
      ok: true,
      value: {
        filename: typeof body.filename === "string" ? body.filename : file.name,
        chunks: typeof body.chunks === "number" ? body.chunks : 0,
      },
    };
  } catch {
    return { ok: false, status: null, message: requestErrorMessage(null) };
  }
}

export async function deleteDocument(id: string): Promise<Result<null>> {
  try {
    const res = await apiFetch(`/api/v1/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok || res.status === 404) return { ok: true, value: null };
    return { ok: false, status: res.status, message: requestErrorMessage(res.status, await readDetail(res)) };
  } catch {
    return { ok: false, status: null, message: requestErrorMessage(null) };
  }
}

export async function searchDocuments(
  query: string,
  k = 5,
): Promise<Result<{ results: SearchResult[]; tookMs: number | null }>> {
  try {
    const res = await apiFetch("/api/v1/documents/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: query.trim().slice(0, 500), k }),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, message: requestErrorMessage(res.status, await readDetail(res)) };
    }
    return { ok: true, value: parseSearchResponse(await res.json()) };
  } catch {
    return { ok: false, status: null, message: requestErrorMessage(null) };
  }
}

export const SAMPLE_FILES = [
  { path: "/samples/kestrel-charge-support-policy.md", filename: "kestrel-charge-support-policy.md" },
  { path: "/samples/agent-fleet-architecture.md", filename: "agent-fleet-architecture.md" },
] as const;

/** Fetch the two bundled sample documents as File objects. */
export async function fetchSampleFiles(): Promise<Result<File[]>> {
  try {
    const files: File[] = [];
    for (const sample of SAMPLE_FILES) {
      const res = await fetch(sample.path);
      if (!res.ok) {
        return { ok: false, status: res.status, message: "The sample files could not be loaded. Please try again." };
      }
      const blob = await res.blob();
      files.push(new File([blob], sample.filename, { type: "text/markdown" }));
    }
    return { ok: true, value: files };
  } catch {
    return { ok: false, status: null, message: requestErrorMessage(null) };
  }
}
