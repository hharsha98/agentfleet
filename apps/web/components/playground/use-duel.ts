"use client";

// One duel: two lanes that run at the same moment, each with its own clock and
// its own failure. A lane that breaks never touches the other one.

import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";

import { cleanUsage } from "./compare";
import { blindOrder, IDLE_LANE, laneErrorText, maxTokensFor, type Lane, type LengthChoice } from "./duel-logic";

export type DuelSetup = {
  task: string;
  system: string;
  temperature: number;
  length: LengthChoice;
};

/** What one duel was run with, so a single lane can be tried again the same way. */
export type DuelRecord = {
  setup: DuelSetup;
  /** The model in the left and in the right lane (after the blind shuffle). */
  models: [string, string];
  blind: boolean;
};

export type Side = "a" | "b";

export type DuelState = {
  record: DuelRecord | null;
  a: Lane;
  b: Lane;
};

const EMPTY: DuelState = { record: null, a: IDLE_LANE, b: IDLE_LANE };

async function runLane(model: string, setup: DuelSetup): Promise<Omit<Lane, "startedAt">> {
  try {
    const maxTokens = maxTokensFor(setup.length);
    const res = await apiFetch("/api/v1/playground/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_prompt: setup.system,
        user_message: setup.task,
        model,
        temperature: setup.temperature,
        ...(maxTokens !== null ? { max_tokens: maxTokens } : {}),
      }),
    });
    const body: unknown = await res.json().catch(() => null);
    const detail = body && typeof body === "object" ? (body as { detail?: unknown }).detail : undefined;
    if (!res.ok) {
      return { status: "error", output: "", usage: null, error: laneErrorText(res.status, detail, res.headers.get("Retry-After")), endedAt: Date.now() };
    }
    const data = (body ?? {}) as { output?: unknown; usage?: unknown };
    const output = typeof data.output === "string" ? data.output : "";
    return { status: "done", output, usage: cleanUsage(data.usage), error: null, endedAt: Date.now() };
  } catch {
    return {
      status: "error",
      output: "",
      usage: null,
      error: "We could not reach the server. Check your connection and try again.",
      endedAt: Date.now(),
    };
  }
}

export function useDuel() {
  const [state, setState] = useState<DuelState>(EMPTY);
  const [now, setNow] = useState(() => Date.now());
  const generation = useRef(0);

  const running = state.a.status === "running" || state.b.status === "running";

  // The clock only ticks while a lane is really waiting for its answer.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [running]);

  const launch = useCallback((side: Side, model: string, setup: DuelSetup, gen: number) => {
    const startedAt = Date.now();
    setNow(startedAt);
    setState((s) => ({ ...s, [side]: { ...IDLE_LANE, status: "running", startedAt } }));
    void runLane(model, setup).then((result) => {
      if (generation.current !== gen) return;
      setState((s) => ({ ...s, [side]: { ...result, startedAt } }));
    });
  }, []);

  const start = useCallback(
    (setup: DuelSetup, modelA: string, modelB: string, blind: boolean) => {
      generation.current += 1;
      const gen = generation.current;
      const swap = blind && blindOrder() === "swap";
      const models: [string, string] = swap ? [modelB, modelA] : [modelA, modelB];
      setState({ record: { setup, models, blind }, a: IDLE_LANE, b: IDLE_LANE });
      launch("a", models[0], setup, gen);
      launch("b", models[1], setup, gen);
    },
    [launch],
  );

  const retry = useCallback(
    (side: Side) => {
      const rec = state.record;
      if (!rec) return;
      launch(side, side === "a" ? rec.models[0] : rec.models[1], rec.setup, generation.current);
    },
    [launch, state.record],
  );

  /** Shows a saved duel again: both answers are already there. */
  const open = useCallback((record: DuelRecord, a: Lane, b: Lane) => {
    generation.current += 1;
    setState({ record, a, b });
  }, []);

  const reset = useCallback(() => {
    generation.current += 1;
    setState(EMPTY);
  }, []);

  return { state, now, running, start, retry, open, reset };
}
