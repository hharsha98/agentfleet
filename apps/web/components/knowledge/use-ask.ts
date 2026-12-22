"use client";

import { useCallback, useRef, useState } from "react";

import { searchDocuments } from "./api";
import type { SearchResult } from "./logic";

export type AskState =
  | { phase: "idle" }
  | { phase: "loading"; query: string; scopeId: string | null }
  | { phase: "error"; query: string; scopeId: string | null; message: string }
  | { phase: "done"; query: string; scopeId: string | null; results: SearchResult[]; tookMs: number | null };

/** Searches the documents. Only the newest question's answer is kept. */
export function useAsk() {
  const [state, setState] = useState<AskState>({ phase: "idle" });
  const ticket = useRef(0);

  const ask = useCallback(async (raw: string, scopeId: string | null) => {
    const query = raw.trim();
    if (!query) return;
    const mine = ++ticket.current;
    setState({ phase: "loading", query, scopeId });
    const res = await searchDocuments(query, { k: 5, documentId: scopeId ?? undefined });
    if (mine !== ticket.current) return;
    setState(
      res.ok
        ? { phase: "done", query, scopeId, results: res.value.results, tookMs: res.value.tookMs }
        : { phase: "error", query, scopeId, message: res.message },
    );
  }, []);

  const clear = useCallback(() => {
    ticket.current += 1;
    setState({ phase: "idle" });
  }, []);

  return { state, ask, clear };
}
