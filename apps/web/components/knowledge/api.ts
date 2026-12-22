import { apiFetch } from "@/lib/api";
import { forget, remember } from "@/lib/trail";

import {
  displayName,
  normalizeKind,
  parseSearchResponse,
  requestErrorMessage,
  type LibDoc,
  type SearchResult,
} from "./logic";

export type Doc = LibDoc;

export type Passage = { ordinal: number; text: string };
export type DocDetail = { doc: Doc; passages: Passage[] };

export type Result<T> = { ok: true; value: T } | { ok: false; status: number | null; message: string };

async function readDetail(res: Response): Promise<unknown> {
  try {
    const body = await res.json();
    return body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
  } catch {
    return undefined;
  }
}

async function failure(res: Response): Promise<{ ok: false; status: number; message: string }> {
  return { ok: false, status: res.status, message: requestErrorMessage(res.status, await readDetail(res)) };
}

function offline(): { ok: false; status: null; message: string } {
  return { ok: false, status: null, message: requestErrorMessage(null) };
}

export function toDoc(raw: unknown): Doc | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string") return null;
  const filename = typeof d.filename === "string" ? d.filename : "Unnamed file";
  const chunks =
    typeof d.chunk_count === "number" ? d.chunk_count : typeof d.chunks === "number" ? d.chunks : 0;
  return {
    id: d.id,
    filename,
    size_bytes: typeof d.size_bytes === "number" ? d.size_bytes : 0,
    status: typeof d.status === "string" ? d.status : "ready",
    created_at: typeof d.created_at === "string" ? d.created_at : new Date(0).toISOString(),
    chunk_count: chunks,
    kind: normalizeKind(d.kind, filename),
  };
}

/** The answer to "add this": the new document, which Home then offers to come back to. */
function added(raw: unknown, status: number): Result<Doc> {
  const doc = toDoc(raw);
  if (!doc) return { ok: false, status, message: requestErrorMessage(500) };
  remember({ kind: "document", id: doc.id, title: displayName(doc.filename), href: "/documents" });
  return { ok: true, value: doc };
}

export async function listDocuments(): Promise<Result<{ docs: Doc[]; total: number | null }>> {
  try {
    const res = await apiFetch("/api/v1/documents?limit=200");
    if (!res.ok) return await failure(res);
    const body: unknown = await res.json();
    const docs = (Array.isArray(body) ? body : []).map(toDoc).filter((d): d is Doc => d !== null);
    const header = res.headers.get("X-Total-Count");
    const total = header !== null && header !== "" && Number.isFinite(Number(header)) ? Number(header) : null;
    return { ok: true, value: { docs, total } };
  } catch {
    return offline();
  }
}

/** One document with its passages (overlap already removed by the API). */
export async function getDocument(id: string): Promise<Result<DocDetail> & { notFound?: boolean }> {
  try {
    const res = await apiFetch(`/api/v1/documents/${encodeURIComponent(id)}`);
    if (res.status === 404) return { ...(await failure(res)), message: "This document is no longer here.", notFound: true };
    if (!res.ok) return await failure(res);
    const body = (await res.json()) as Record<string, unknown>;
    const doc = toDoc(body);
    if (!doc) return { ok: false, status: res.status, message: requestErrorMessage(500) };
    const rawPassages = Array.isArray(body.passages) ? body.passages : [];
    const passages: Passage[] = [];
    for (const p of rawPassages) {
      if (p && typeof p === "object" && typeof (p as Passage).text === "string") {
        const o = p as Record<string, unknown>;
        passages.push({ ordinal: typeof o.ordinal === "number" ? o.ordinal : passages.length, text: String(o.text) });
      }
    }
    return { ok: true, value: { doc, passages } };
  } catch {
    return offline();
  }
}

export async function uploadDocument(file: File): Promise<Result<Doc>> {
  try {
    const form = new FormData();
    form.append("file", file);
    const res = await apiFetch("/api/v1/documents", { method: "POST", body: form });
    if (!res.ok) return await failure(res);
    return added(await res.json(), res.status);
  } catch {
    return offline();
  }
}

async function postJson(path: string, payload: unknown): Promise<Result<Doc>> {
  try {
    const res = await apiFetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.status === 404 || res.status === 405) {
      return { ok: false, status: res.status, message: "This part is not switched on yet. Please try again later." };
    }
    if (!res.ok) return await failure(res);
    return added(await res.json(), res.status);
  } catch {
    return offline();
  }
}

export function addTextDocument(title: string, text: string): Promise<Result<Doc>> {
  return postJson("/api/v1/documents/text", { title: title.trim(), text });
}

export function addWebDocument(url: string): Promise<Result<Doc>> {
  return postJson("/api/v1/documents/url", { url: url.trim() });
}

export async function deleteDocument(id: string): Promise<Result<null>> {
  try {
    const res = await apiFetch(`/api/v1/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok || res.status === 404) {
      forget("document", id);
      return { ok: true, value: null };
    }
    return await failure(res);
  } catch {
    return offline();
  }
}

export async function searchDocuments(
  query: string,
  opts: { k?: number; documentId?: string } = {},
): Promise<Result<{ results: SearchResult[]; tookMs: number | null }>> {
  try {
    const res = await apiFetch("/api/v1/documents/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: query.trim().slice(0, 500),
        k: opts.k ?? 5,
        ...(opts.documentId ? { document_id: opts.documentId } : {}),
      }),
    });
    if (!res.ok) return await failure(res);
    return { ok: true, value: parseSearchResponse(await res.json()) };
  } catch {
    return offline();
  }
}

/** Fetch a bundled sample file as a File, ready to upload. */
export async function fetchSampleFile(path: string, filename: string): Promise<Result<File>> {
  try {
    const res = await fetch(path);
    if (!res.ok) return { ok: false, status: res.status, message: "The sample could not be loaded. Please try again." };
    const blob = await res.blob();
    return { ok: true, value: new File([blob], filename, { type: "text/markdown" }) };
  } catch {
    return offline();
  }
}
