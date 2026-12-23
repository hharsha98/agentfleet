"use client";

// Everything that talks to the server for one workflow: load, save (creating
// the workflow on the first save), check and run. A workflow that was never
// saved has no id and no row in the database; the row appears on the first
// Save, Check or Run. The page never keeps two copies of the graph: the draft
// owns it, this hook only reads it and writes it to the API.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { apiFetch } from "@/lib/api";
import { remember } from "@/lib/trail";
import { WORKFLOW_EXAMPLES } from "@/lib/workflow-examples";

import { agentName, type PickerAgent } from "./agent-copy";
import { emptyCheck, summarizeCheck, type ApiValidation, type CheckResult } from "./check-logic";
import { readGraph, structureKey, toApiGraph } from "./graph-model";
import type { WorkflowDraft } from "./use-workflow-draft";
import { createWorkflow, runWorkflow } from "./workflow-api";

export const OFFLINE_MESSAGE =
  "The server may be waking up (about 10 to 20 seconds on the hosted demo), or it is not running locally. Reload in a moment.";
const UNTITLED = "Untitled workflow";

export type SessionStatus = "loading" | "ready" | "not-found" | "error";
export type SaveState = "idle" | "saving" | "saved" | "error";
/** Why a save was refused, when there is something the person can do about it. */
export type SaveProblem = "readonly" | "gone" | null;

/** So Home can offer to come back to it. */
function rememberWorkflow(id: string, title: string) {
  remember({ kind: "workflow", id, title, href: `/workflows/${id}` });
}

type Saved = { name: string; description: string; key: string };

function failText(status: number, detail: unknown, what: string): string {
  if (status === 429 || status === 503) return "The server is busy. Try again in a minute.";
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  return `${what} (error ${status}).`;
}

export function useWorkflowSession(draft: WorkflowDraft, workflowId: string | null, exampleId: string | null) {
  const router = useRouter();
  const [status, setStatus] = useState<SessionStatus>(workflowId ? "loading" : "ready");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [agents, setAgents] = useState<PickerAgent[]>([]);
  const [agentsLoaded, setAgentsLoaded] = useState(false);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [savedId, setSavedIdState] = useState<string | null>(workflowId);
  const [saved, setSavedState] = useState<Saved | null>(null);
  // The same two facts, readable straight away. A save that has just finished
  // must be visible to the next step of the same click (Run saves, then runs),
  // before React has drawn again.
  const savedIdRef = useRef<string | null>(workflowId);
  const savedRef = useRef<Saved | null>(null);
  const savingRef = useRef(false);
  const setSavedId = useCallback((id: string | null) => {
    savedIdRef.current = id;
    setSavedIdState(id);
  }, []);
  const setSaved = useCallback((s: Saved | null) => {
    savedRef.current = s;
    setSavedState(s);
  }, []);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveProblem, setSaveProblem] = useState<SaveProblem>(null);

  const [check, setCheck] = useState<{ result: CheckResult; key: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  // It belongs to the steps it was about: change them and the note is gone.
  const [runNote, setRunNote] = useState<{ text: string; steps: string } | null>(null);

  const { graph, replace } = draft;
  const nameOf = useCallback((slug: string) => agentName(slug, agents), [agents]);
  const apiGraph = useMemo(() => toApiGraph(graph, nameOf), [graph, nameOf]);
  const savedName = name.trim() || UNTITLED;
  const key = useMemo(() => JSON.stringify(apiGraph), [apiGraph]);

  const isNew = savedId === null;
  const dirty = isNew
    ? name.trim() !== "" || description.trim() !== "" || graph.nodes.length > 0
    : saved !== null && (saved.name !== savedName || saved.description !== description || saved.key !== key);

  // --- load ------------------------------------------------------------------
  const replaceRef = useRef(replace);
  useEffect(() => {
    replaceRef.current = replace;
  });
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const [wf, ag] = await Promise.all([
          workflowId ? apiFetch(`/api/v1/workflows/${workflowId}`) : Promise.resolve(null),
          apiFetch("/api/v1/agents").catch(() => null),
        ]);
        if (cancelled) return;
        const list: PickerAgent[] = ag && ag.ok ? await ag.json().catch(() => []) : [];
        if (cancelled) return;
        setAgents(Array.isArray(list) ? list : []);
        setAgentsLoaded(true);

        if (!wf) {
          const example = exampleId ? WORKFLOW_EXAMPLES.find((e) => e.id === exampleId) : undefined;
          if (example) {
            replaceRef.current(readGraph(example.graph));
            setName(example.name);
            setDescription(example.description);
            // Read once; the address goes back to the plain "new" page.
            window.history.replaceState(null, "", "/workflows/new");
          }
          return;
        }
        if (wf.status === 404 || wf.status === 422) {
          setStatus("not-found");
          return;
        }
        if (!wf.ok) {
          setLoadError(
            wf.status >= 500 ? OFFLINE_MESSAGE : wf.status === 429 ? "The server is busy. Try again in a minute." : `Could not load this workflow (error ${wf.status}).`,
          );
          setStatus("error");
          return;
        }
        const body: { name: string; description: string; graph: unknown } = await wf.json();
        if (cancelled) return;
        const g = readGraph(body.graph);
        replaceRef.current(g);
        setName(body.name);
        setDescription(body.description ?? "");
        const names = Array.isArray(list) ? list : [];
        setSaved({
          name: body.name,
          description: body.description ?? "",
          key: JSON.stringify(toApiGraph(g, (s) => agentName(s, names))),
        });
        setStatus("ready");
      } catch {
        if (!cancelled) {
          setAgentsLoaded(true);
          if (workflowId) {
            setLoadError(OFFLINE_MESSAGE);
            setStatus("error");
          }
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [workflowId, exampleId, setSaved]);

  // --- save ------------------------------------------------------------------
  /** Saves when there is something to save. Resolves to the workflow's id, or null when it failed. */
  const save = useCallback(async (): Promise<string | null> => {
    if (savingRef.current) return null;
    const known = savedIdRef.current;
    const was = savedRef.current;
    const changed = !was || was.name !== savedName || was.description !== description || was.key !== key;
    if (known && !changed) return known;
    savingRef.current = true;
    setSaveState("saving");
    setSaveError(null);
    setSaveProblem(null);
    const payload = { name: savedName, description, graph: apiGraph };
    const snapshot: Saved = { name: savedName, description, key };
    try {
      if (!known) {
        const res = await createWorkflow(payload);
        if (!res.ok) {
          setSaveError(res.message);
          setSaveState("error");
          return null;
        }
        setSavedId(res.id);
        setSaved(snapshot);
        setSaveState("saved");
        // The address now names the workflow, without reloading the page.
        window.history.replaceState(null, "", `/workflows/${res.id}`);
        rememberWorkflow(res.id, savedName);
        return res.id;
      }
      const res = await apiFetch(`/api/v1/workflows/${known}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 403) {
          setSaveProblem("readonly");
          setSaveError("This workflow belongs to the demo, so it cannot be changed. You can save your changes as your own copy.");
        } else if (res.status === 404) {
          setSaveProblem("gone");
          setSaveError("This workflow was deleted somewhere else. You can save it again as a new one.");
        } else {
          setSaveError(failText(res.status, body?.detail, "Saving did not work"));
        }
        setSaveState("error");
        return null;
      }
      setSaved(snapshot);
      setSaveState("saved");
      rememberWorkflow(known, savedName);
      return known;
    } catch {
      setSaveError("Could not reach the server. Please try again.");
      setSaveState("error");
      return null;
    } finally {
      savingRef.current = false;
    }
  }, [savedName, description, apiGraph, key, setSavedId, setSaved]);

  /** Saves what is on screen as a new workflow of the person's own, and opens it. */
  const saveAsCopy = useCallback(
    async (suffix = " (copy)"): Promise<boolean> => {
      if (savingRef.current) return false; // a second press must not make a second copy
      savingRef.current = true;
      setSaveState("saving");
      setSaveError(null);
      try {
        const res = await createWorkflow({
          name: `${savedName.slice(0, 120 - suffix.length)}${suffix}`,
          description,
          graph: apiGraph,
        });
        if (!res.ok) {
          setSaveError(res.message);
          setSaveState("error");
          return false;
        }
        setSaveState("idle");
        rememberWorkflow(res.id, `${savedName}${suffix}`);
        router.push(`/workflows/${res.id}`);
        return true;
      } finally {
        savingRef.current = false;
      }
    },
    [savedName, description, apiGraph, router],
  );

  /** For a workflow someone deleted elsewhere: create it again under a new id. */
  const saveAsNew = useCallback(async (): Promise<boolean> => saveAsCopy(""), [saveAsCopy]);

  // --- check and run ---------------------------------------------------------
  const runCheck = useCallback(async (): Promise<CheckResult | null> => {
    setCheckError(null);
    const fresh = structureKey(graph);
    if (graph.nodes.length === 0) {
      const result = emptyCheck();
      setCheck({ result, key: fresh });
      return result;
    }
    setChecking(true);
    try {
      const id = await save();
      if (!id) {
        setCheckError("Your changes could not be saved, so nothing was checked.");
        return null;
      }
      const res = await apiFetch(`/api/v1/workflows/${id}/validate`, { method: "POST" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setCheckError(failText(res.status, body?.detail, "The check did not work"));
        return null;
      }
      const result = summarizeCheck((await res.json()) as ApiValidation, graph);
      setCheck({ result, key: fresh });
      return result;
    } catch {
      setCheckError("Could not reach the server. Please try again.");
      return null;
    } finally {
      setChecking(false);
    }
  }, [graph, save]);

  const run = useCallback(async () => {
    if (running) return;
    const setRunError = (text: string | null) => setRunNote(text === null ? null : { text, steps: structureKey(graph) });
    setRunError(null);
    if (graph.nodes.length === 0) {
      setRunError("Add at least one step first, then run it.");
      return;
    }
    setRunning(true);
    let leaving = false;
    try {
      const fresh = check && check.key === structureKey(graph) && !dirty ? check.result : null;
      const result = fresh ?? (await runCheck());
      if (!result) {
        setRunError("Could not check the workflow, so it was not started.");
        setRunning(false);
        return;
      }
      if (!result.ok) {
        // The list of problems is already on screen; say why nothing started.
        setRunError("Fix the problems in the list first, then run it.");
        setRunning(false);
        return;
      }
      const id = await save();
      if (!id) {
        setRunError("Your changes could not be saved, so it was not started.");
        setRunning(false);
        return;
      }
      const started = await runWorkflow(id, savedName);
      if (started.ok) {
        // The page is leaving: keep the button busy so it cannot start twice.
        leaving = true;
        router.push(`/missions?run=${started.runId}`);
        return;
      }
      setRunError(started.message);
    } finally {
      if (!leaving) setRunning(false);
    }
  }, [running, graph, check, dirty, runCheck, save, router, savedName]);

  const freshCheck = check && check.key === structureKey(graph) ? check.result : null;
  const clearCheck = useCallback(() => setCheck(null), []);
  const runError = runNote && runNote.steps === structureKey(graph) ? runNote.text : null;

  return {
    status,
    loadError,
    agents,
    agentsLoaded,
    nameOf,
    name,
    setName,
    description,
    setDescription,
    savedId,
    isNew,
    dirty,
    saveState,
    saveError,
    saveProblem,
    save,
    saveAsCopy,
    saveAsNew,
    check: freshCheck,
    checking,
    checkError,
    runCheck,
    clearCheck,
    running,
    runError,
    run,
  };
}
