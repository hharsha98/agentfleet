"use client";

// Scans while you type: 500 ms after the last key, only when the text really
// changed, and the request before it is cancelled. After a 429 it stops
// scanning by itself and waits for the "Check it" button.

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";

import { analyze, isLimited, parseScanResponse, scanErrorMessage, type Analysis, type ScanResponse } from "./logic";

export const DEBOUNCE_MS = 500;

export type LiveState =
  | { phase: "idle" }
  | { phase: "scanning"; text: string }
  | { phase: "done"; text: string; scan: ScanResponse; analysis: Analysis; id: number }
  | { phase: "error"; text: string; message: string }
  | { phase: "limited"; text: string };

export function useLiveScan(text: string) {
  const [state, setState] = useState<LiveState>({ phase: "idle" });
  const [limited, setLimited] = useState(false);
  const last = useRef("");
  const counter = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const run = useCallback(async (body: string) => {
    controller.current?.abort();
    const mine = new AbortController();
    controller.current = mine;
    setState({ phase: "scanning", text: body });
    try {
      const res = await apiFetch("/api/v1/guardrails/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body }),
        signal: mine.signal,
      });
      if (mine.signal.aborted) return;
      if (res.ok) {
        const scan = parseScanResponse(await res.json().catch(() => null));
        if (mine.signal.aborted) return;
        last.current = body;
        setLimited(false);
        setState(
          scan
            ? { phase: "done", text: body, scan, analysis: analyze(body, scan), id: ++counter.current }
            : { phase: "error", text: body, message: "The server sent back something we could not read. Please try again." },
        );
        return;
      }
      if (isLimited(res.status)) {
        setLimited(true);
        setState({ phase: "limited", text: body });
        return;
      }
      const detail = await res
        .json()
        .then((b: { detail?: unknown }) => b?.detail)
        .catch(() => undefined);
      setState({ phase: "error", text: body, message: scanErrorMessage(res.status, detail) });
    } catch {
      if (mine.signal.aborted) return;
      setState({ phase: "error", text: body, message: scanErrorMessage(null) });
    }
  }, []);

  useEffect(() => {
    const body = text;
    if (!body.trim() || limited || body === last.current) return;
    const timer = window.setTimeout(() => void run(body), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [text, limited, run]);

  // Leaving the page cancels whatever is still on its way.
  useEffect(() => () => controller.current?.abort(), []);

  /** The "Check it" button, and "Try again" after an error. */
  const checkNow = useCallback(() => {
    if (text.trim()) void run(text);
  }, [text, run]);

  // An empty box always reads as idle, whatever the last answer was.
  const shown: LiveState = text.trim() ? state : { phase: "idle" };
  return { state: shown, limited, checkNow };
}
