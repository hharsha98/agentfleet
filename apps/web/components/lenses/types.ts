// A lens is what makes one agent's studio its own: a "bench" to put the request
// together by touching things, and a "lens" that shows the result in the shape
// that fits it (a diagram, a table, a verdict) instead of a wall of text.

import type { ComponentType } from "react";

import type { ResultData } from "@/components/results/answer-view";
import type { RunState } from "@/components/studio/use-studio-run";

export type BenchProps = {
  /** A run is going on: the bench stays visible but cannot start another. */
  busy: boolean;
  /** Start a run with this complete request. */
  onRun: (prompt: string) => void;
  /** A rough, honest duration such as "about 20 seconds", shown beside the button. */
  time?: string;
};

export type LensProps = {
  run: RunState;
  data: ResultData;
  /** True while this or another run is still going. */
  busy: boolean;
  /** Ask a follow-up in the same conversation. */
  onAsk: (text: string) => void;
};

export type LensShows = {
  /** How many of the answer's diagrams the lens draws. */
  diagrams?: number;
  charts?: boolean;
  queries?: boolean;
  /** Lists the lens shows word for word as cards, by the line they start on, with the words left in their place. */
  lists?: ReadonlyMap<number, string>;
  /** The list of sources. */
  sources?: boolean;
};

export type AgentLens = {
  Bench?: ComponentType<BenchProps>;
  /** Tab label for the bench, e.g. "Blueprint table". */
  benchLabel?: string;
  /** One plain sentence under the tab. Left out when the desk itself opens by saying what to do. */
  benchHint?: string;
  /** The bench draws its own large picture: it gets the full width and the agent's idle stage stays away. */
  benchOwnStage?: boolean;
  Lens?: ComponentType<LensProps>;
  /**
   * How much of the answer the lens shows. `true`: everything that matters, so
   * the plain text folds away behind a button. `"whole"`: the complete text
   * itself, so the page does not print it a second time.
   */
  coversAnswer?: (run: RunState) => boolean | "whole";
  /** Parts the lens already shows. The page leaves them out of the text below. */
  shows?: (run: RunState) => LensShows;
};
