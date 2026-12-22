"use client";

// The graph being edited, with undo and redo, and which step is selected.
// Every change goes through `apply`, which takes a pure function from
// graph-model.ts, so the history only ever holds whole, valid graphs.

import { useCallback, useState } from "react";

import { canRedo, canUndo, commit, createHistory, redo, reset, undo, type History } from "./history";
import { EMPTY_GRAPH, hasNode, type WorkflowGraph } from "./graph-model";

export function useWorkflowDraft() {
  const [hist, setHist] = useState<History<WorkflowGraph>>(() => createHistory(EMPTY_GRAPH));
  const [selectedRaw, setSelected] = useState<string | null>(null);

  const graph = hist.present;
  // A step that no longer exists (deleted, or undone away) is simply not selected.
  const selectedId = selectedRaw && hasNode(graph, selectedRaw) ? selectedRaw : null;

  /** Change the graph. A `key` lets quick typing merge into one undo step. */
  const apply = useCallback((fn: (g: WorkflowGraph) => WorkflowGraph, key?: string) => {
    setHist((h) => commit(h, fn(h.present), { key }));
  }, []);

  /** Start over with a graph that was just loaded: no undo past this point. */
  const replace = useCallback((g: WorkflowGraph) => {
    setHist(reset(g));
    setSelected(null);
  }, []);

  const doUndo = useCallback(() => setHist((h) => undo(h)), []);
  const doRedo = useCallback(() => setHist((h) => redo(h)), []);

  return {
    graph,
    selectedId,
    select: setSelected,
    apply,
    replace,
    undo: doUndo,
    redo: doRedo,
    canUndo: canUndo(hist),
    canRedo: canRedo(hist),
  };
}

export type WorkflowDraft = ReturnType<typeof useWorkflowDraft>;
