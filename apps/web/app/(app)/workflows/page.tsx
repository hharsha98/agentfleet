"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, LinkButton, Skeleton, TextInput } from "@/components/kit";
import { relativeTime } from "@/components/mission/history-logic";
import { useNow } from "@/components/mission/use-mission-hooks";
import { EmptyRoom, Room, RoomHeader, RoomTabPanel, RoomTabs, useRoomTab, type TourStep } from "@/components/room";
import {
  SEARCH_FROM,
  chainRounds,
  cleanupSentence,
  draftsLine,
  matchesQuery,
  splitDrafts,
  type ChainStep,
  type CleanupResult,
} from "@/components/workflow/chain-logic";
import { ConfirmDialog } from "@/components/workflow/confirm-dialog";
import { openBlanks, type WorkflowGraph } from "@/components/workflow/graph-model";
import { HeroMachine } from "@/components/workflow/hero-machine";
import { WorkflowCard } from "@/components/workflow/workflow-cards";
import { createWorkflow, findExampleCopy, runWorkflow } from "@/components/workflow/workflow-api";
import { apiFetch } from "@/lib/api";
import { forget } from "@/lib/trail";
import { WORKFLOW_EXAMPLES, type WorkflowExample } from "@/lib/workflow-examples";

type Summary = {
  id: string;
  name: string;
  description: string;
  node_count: number;
  edge_count: number;
  created_at: string;
  updated_at: string;
};

// Only the newest few saved workflows get a picture (one extra request each).
const PREVIEW_LIMIT = 12;

const TOUR: TourStep[] = [
  { target: "wf-hero", title: "One chain, left to right", body: "Each tile is an agent and the line under it says its job. Pick another example below to see a different chain." },
  { target: "wf-tabs", title: "Examples and yours", body: "Examples are ready to run. Anything you build and save shows up under Yours." },
  { target: "wf-build", title: "Build your own", body: "Start from a blank canvas or a short starter idea, link the steps, and press Run." },
];

type PendingRun = { name: string; blanks?: string; start: () => Promise<void> } | null;

export default function WorkflowsPage() {
  const router = useRouter();
  const [tab, setTab] = useRoomTab(["examples", "yours"], "examples");
  const [workflows, setWorkflows] = useState<Summary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [pendingRun, setPendingRun] = useState<PendingRun>(null);
  const [toDelete, setToDelete] = useState<Summary | null>(null);
  const [heroId, setHeroId] = useState(WORKFLOW_EXAMPLES[0].id);
  const [query, setQuery] = useState("");
  const [showDrafts, setShowDrafts] = useState(false);
  const [confirmDrafts, setConfirmDrafts] = useState(false);
  const [cleanup, setCleanup] = useState<{ done: number; total: number } | null>(null);
  const [cleanupResult, setCleanupResult] = useState<string | null>(null);
  const [graphs, setGraphs] = useState<Record<string, WorkflowGraph>>({});
  const requested = useRef(new Set<string>());
  const nowMs = useNow(loaded, 30_000);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/workflows?limit=200");
      if (res.ok) {
        const body = await res.json();
        setWorkflows(Array.isArray(body) ? body : []);
        setLoadError(null);
      } else if (res.status === 429 || res.status === 503) {
        setLoadError("The server is busy. Try again in a minute.");
      } else {
        setLoadError("Your workflows could not load. The server may be waking up, so try again in a moment.");
      }
    } catch {
      setLoadError("Your workflows could not load. Check the connection, or try again in a moment.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // Fetch on mount: state is set only after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  const { real, empty } = useMemo(() => splitDrafts(workflows), [workflows]);

  // Pictures for the newest saved workflows; a failed one just shows no picture.
  useEffect(() => {
    let cancelled = false;
    for (const w of real.slice(0, PREVIEW_LIMIT)) {
      if (requested.current.has(w.id)) continue;
      requested.current.add(w.id);
      void (async () => {
        try {
          const res = await apiFetch(`/api/v1/workflows/${w.id}`);
          if (!res.ok || cancelled) return;
          const body = await res.json();
          if (body?.graph && Array.isArray(body.graph.nodes)) {
            setGraphs((g) => ({ ...g, [w.id]: { schema_version: 1, nodes: body.graph.nodes, edges: body.graph.edges ?? [] } }));
          }
        } catch {
          requested.current.delete(w.id);
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [real]);

  // --- doing things ---------------------------------------------------------
  async function copyOf(example: WorkflowExample): Promise<{ ok: true; id: string; created: boolean } | { ok: false; message: string }> {
    const existing = loaded
      ? findExampleCopy(example, real, graphs)
      : null;
    if (existing) return { ok: true, id: existing, created: false };
    const res = await createWorkflow({ name: example.name, description: example.description, graph: example.graph });
    return res.ok ? { ok: true, id: res.id, created: true } : res;
  }

  async function runExample(example: WorkflowExample) {
    setBusy(`run:${example.id}`);
    setNote(null);
    const created = await copyOf(example);
    if (!created.ok) {
      setNote(`Could not start "${example.name}". ${created.message}`);
      setBusy(null);
      return;
    }
    const run = await runWorkflow(created.id, example.name);
    if (run.ok) {
      router.push(`/missions?run=${run.runId}`);
      return;
    }
    setNote(created.created ? `${run.message} A copy of "${example.name}" was saved to Yours.` : run.message);
    setBusy(null);
    void refresh();
  }

  async function runSaved(w: Summary) {
    setBusy(`run:${w.id}`);
    setNote(null);
    const run = await runWorkflow(w.id, w.name);
    if (run.ok) {
      router.push(`/missions?run=${run.runId}`);
      return;
    }
    setNote(run.message);
    setBusy(null);
  }

  // "Open" on an example starts an unsaved copy in the builder: no row is made
  // until it is saved.
  function openExample(example: WorkflowExample) {
    setBusy(`open:${example.id}`);
    router.push(`/workflows/new?example=${encodeURIComponent(example.id)}`);
  }

  async function deleteOne(w: Summary): Promise<boolean> {
    try {
      const res = await apiFetch(`/api/v1/workflows/${w.id}`, { method: "DELETE" });
      const gone = res.ok || res.status === 404;
      if (gone) forget("workflow", w.id);
      return gone;
    } catch {
      return false;
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const w = toDelete;
    setBusy(`delete:${w.id}`);
    const ok = await deleteOne(w);
    setBusy(null);
    setToDelete(null);
    if (ok) await refresh();
    else setNote(`Could not delete "${w.name}". It may belong to the demo.`);
  }

  async function deleteAllEmpty() {
    setConfirmDrafts(false);
    setCleanupResult(null);
    const list = [...empty];
    let deleted = 0;
    setCleanup({ done: 0, total: list.length });
    let processed = 0;
    for (const w of list) {
      if (await deleteOne(w)) deleted += 1;
      processed += 1;
      setCleanup({ done: processed, total: list.length });
    }
    const result: CleanupResult = { deleted, kept: list.length - deleted };
    setCleanup(null);
    setCleanupResult(cleanupSentence(result));
    await refresh();
  }

  // --- derived --------------------------------------------------------------
  const hero = WORKFLOW_EXAMPLES.find((e) => e.id === heroId) ?? WORKFLOW_EXAMPLES[0];
  const roundsOfExample = (e: WorkflowExample) => chainRounds(e.graph as unknown as WorkflowGraph, e.jobs);
  const roundsOfSaved = (id: string): ChainStep[][] | null => (graphs[id] ? chainRounds(graphs[id]) : null);
  const shownReal = real.filter((w) => matchesQuery(w, query));
  const anyBusy = busy !== null;

  const tabs = [
    { id: "examples", label: "Examples" },
    { id: "yours", label: loaded && real.length > 0 ? `Yours (${real.length})` : "Yours" },
  ];

  return (
    <Room id="workflows">
      <RoomHeader
        lead="A workflow links agents into one repeatable job. The first agent's result feeds the next, and steps with nothing between them run at the same time."
        actions={
          <span data-tour="wf-build">
            <LinkButton href="/workflows/new" icon="plus">
              Build your own
            </LinkButton>
          </span>
        }
        tour={{ id: "workflows-list", steps: TOUR }}
      />

      <div data-tour="wf-hero">
        <HeroMachine
          example={hero}
          busy={busy === `run:${hero.id}` ? "run" : busy === `open:${hero.id}` ? "open" : null}
          onRun={() => setPendingRun({ name: hero.name, start: () => runExample(hero) })}
          onOpen={() => openExample(hero)}
        />
        <div role="group" aria-label="Pick an example chain" className="mt-5 flex flex-wrap gap-2">
          {WORKFLOW_EXAMPLES.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={e.id === heroId}
              onClick={() => setHeroId(e.id)}
              className={`kit-t kit-focus min-h-10 cursor-pointer rounded-lg border px-3.5 text-sm ${
                e.id === heroId ? "border-white/30 bg-white/[0.09] text-foreground" : "border-hairline text-muted hover:border-white/20 hover:text-foreground"
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite">
        {note ? (
          <p role="status" className="mt-5 rounded-xl border border-hue-amber/35 bg-hue-amber/[0.07] px-4 py-3 text-sm text-foreground">
            {note}
          </p>
        ) : null}
      </div>

      <div className="mt-12" data-tour="wf-tabs">
        <RoomTabs tabs={tabs} value={tab} onChange={setTab} ariaLabel="Workflows" />
      </div>

      <RoomTabPanel id="examples" active={tab === "examples"}>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {WORKFLOW_EXAMPLES.map((e) => (
            <li key={e.id}>
              <WorkflowCard
                title={e.name}
                line={e.promise}
                rounds={roundsOfExample(e)}
                busy={busy === `run:${e.id}` ? "run" : busy === `open:${e.id}` ? "open" : null}
                anyBusy={anyBusy}
                canRun
                onRun={() => setPendingRun({ name: e.name, start: () => runExample(e) })}
                onOpen={() => openExample(e)}
              />
            </li>
          ))}
        </ul>
      </RoomTabPanel>

      <RoomTabPanel id="yours" active={tab === "yours"}>
        {!loaded ? (
          <div aria-busy="true" aria-label="Loading your workflows" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={230} className="rounded-xl" />
            ))}
          </div>
        ) : loadError ? (
          <EmptyRoom
            className="mt-6"
            picture="workflows"
            title="Your workflows did not load"
            body={loadError}
            action={
              <Button variant="secondary" icon="refresh" onClick={() => void refresh()}>
                Try again
              </Button>
            }
          />
        ) : (
          <>
            {real.length === 0 ? (
              <EmptyRoom
                className="mt-6"
                picture="workflows"
                title="Nothing of yours yet"
                body="Build a chain from scratch, or open one of the examples and change it. What you save shows up here."
                action={
                  <div className="flex flex-wrap justify-center gap-3">
                    <LinkButton href="/workflows/new" icon="plus">
                      Build your own
                    </LinkButton>
                    <Button variant="secondary" onClick={() => setTab("examples")}>
                      See the examples
                    </Button>
                  </div>
                }
              />
            ) : (
              <>
                {real.length > SEARCH_FROM ? (
                  <div className="mt-6 max-w-sm">
                    <TextInput
                      aria-label="Search your workflows"
                      placeholder="Search your workflows"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                ) : null}
                <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {shownReal.map((w) => (
                    <li key={w.id}>
                      <WorkflowCard
                        title={w.name}
                        line={w.description || `${w.node_count} ${w.node_count === 1 ? "step" : "steps"}`}
                        meta={`Edited ${relativeTime(Date.parse(w.updated_at) || null, nowMs)}`}
                        rounds={roundsOfSaved(w.id)}
                        busy={busy === `run:${w.id}` ? "run" : null}
                        anyBusy={anyBusy}
                        canRun={w.node_count > 0}
                        onRun={() =>
                          setPendingRun({
                            name: w.name,
                            blanks: graphs[w.id] ? openBlanks(graphs[w.id]).map((b) => b.text).join(", ") : "",
                            start: () => runSaved(w),
                          })
                        }
                        onOpen={() => router.push(`/workflows/${w.id}`)}
                        onDelete={() => setToDelete(w)}
                      />
                    </li>
                  ))}
                </ul>
                {shownReal.length === 0 ? <p className="mt-6 text-sm text-muted">No workflow matches that search.</p> : null}
              </>
            )}

            {empty.length > 0 || cleanup || cleanupResult ? (
              <div className="mt-8 rounded-xl border border-hairline px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="min-w-0 flex-1 basis-56 text-sm text-muted" aria-live="polite">
                    {cleanup
                      ? `Deleting ${Math.min(cleanup.done, cleanup.total)} of ${cleanup.total}…`
                      : cleanupResult
                        ? cleanupResult
                        : draftsLine(empty.length)}
                  </p>
                  {empty.length > 0 && !cleanup ? (
                    <>
                      <Button size="sm" variant="ghost" aria-expanded={showDrafts} onClick={() => setShowDrafts((v) => !v)}>
                        {showDrafts ? "Hide" : "Show"}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setConfirmDrafts(true)}>
                        Delete all empty drafts
                      </Button>
                    </>
                  ) : null}
                </div>
                {showDrafts && empty.length > 0 ? (
                  <ul className="mt-3 divide-y divide-hairline">
                    {empty.map((w) => (
                      <li key={w.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate text-foreground">{w.name}</span>
                        <span className="flex shrink-0 gap-1">
                          <Button size="sm" variant="ghost" onClick={() => router.push(`/workflows/${w.id}`)}>
                            Open
                          </Button>
                          <Button size="sm" variant="ghost" aria-label={`Delete ${w.name}`} onClick={() => setToDelete(w)}>
                            Delete
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </RoomTabPanel>

      <ConfirmDialog
        open={pendingRun !== null}
        title={pendingRun ? `Run "${pendingRun.name}" now?` : ""}
        choices={[
          {
            label: "Run it",
            variant: "primary",
            onClick: () => {
              const p = pendingRun;
              setPendingRun(null);
              void p?.start();
            },
          },
          { label: "Not now", onClick: () => setPendingRun(null) },
        ]}
        onCancel={() => setPendingRun(null)}
      >
        {pendingRun?.blanks ? (
          <span className="mb-3 block text-foreground">
            Still to fill in: {pendingRun.blanks}. Open it to write your own, or the agents have to guess.
          </span>
        ) : null}
        This starts a mission and uses part of the shared daily AI allowance. You can watch it on the mission board.
      </ConfirmDialog>

      <ConfirmDialog
        open={toDelete !== null}
        title={toDelete ? `Delete "${toDelete.name}"?` : ""}
        choices={[
          { label: "Yes, delete it", variant: "danger", busy: busy?.startsWith("delete:") ?? false, onClick: () => void confirmDelete() },
          { label: "Keep it", onClick: () => setToDelete(null) },
        ]}
        onCancel={() => setToDelete(null)}
      >
        It is removed for good. Missions that already ran from it stay as they are.
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmDrafts}
        title={`Delete ${draftsLine(empty.length)}?`}
        choices={[
          { label: "Delete them", variant: "danger", onClick: () => void deleteAllEmpty() },
          { label: "Keep them", onClick: () => setConfirmDrafts(false) },
        ]}
        onCancel={() => setConfirmDrafts(false)}
      >
        These workflows have no steps. Anything the demo owns stays, and you will be told how many that was.
      </ConfirmDialog>
    </Room>
  );
}
