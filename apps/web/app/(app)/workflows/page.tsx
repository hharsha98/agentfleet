"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Panel } from "@/components/dash/panel";
import { EmptyState } from "@/components/empty-state";
import { Button, LinkButton, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { Reveal } from "@/components/landing/reveal";
import { relativeTime } from "@/components/mission/history-logic";
import { useNow } from "@/components/mission/use-mission-hooks";
import { PageHeader } from "@/components/page-header";
import { Term } from "@/components/term";
import { agentDisplayName } from "@/components/workflow/format";
import { MiniGraph } from "@/components/workflow/mini-graph";
import type { MiniInputEdge, MiniInputNode } from "@/components/workflow/mini-graph-logic";
import {
  BLANK_GRAPH,
  createWorkflow,
  findExampleCopy,
  runWorkflow,
} from "@/components/workflow/workflow-api";
import { apiFetch } from "@/lib/api";
import { WORKFLOW_EXAMPLES, type WorkflowExample } from "@/lib/workflow-examples";

type WorkflowSummary = {
  id: string;
  name: string;
  description: string;
  node_count: number;
  edge_count: number;
  created_at: string;
  updated_at: string;
};

type Preview = { nodes: MiniInputNode[]; edges: MiniInputEdge[] };

// Only the newest few saved workflows get a picture (one extra request each).
const PREVIEW_LIMIT = 12;

// One card at a time can be asking "are you sure?".
type Ask = { kind: "run-example" | "run-saved" | "delete"; id: string } | null;

function uniqueSlugs(nodes: MiniInputNode[]): string[] {
  return [...new Set(nodes.map((n) => n.agent_slug).filter((s): s is string => !!s))];
}

function GlyphRow({ slugs }: { slugs: string[] }) {
  if (slugs.length === 0) return null;
  const shown = slugs.slice(0, 5);
  return (
    <span
      className="flex items-center gap-1"
      aria-label={`Agents: ${slugs.map(agentDisplayName).join(", ")}`}
    >
      {shown.map((s) => (
        <AgentGlyph key={s} slug={s} name={agentDisplayName(s)} size="xs" />
      ))}
      {slugs.length > shown.length ? (
        <span className="text-[11px] tabular-nums text-muted">+{slugs.length - shown.length}</span>
      ) : null}
    </span>
  );
}

// The one-line "are you sure?" that replaces a card's buttons. It is a real
// group with a label, so a screen reader hears the question first.
function Confirm({
  question,
  yes,
  danger,
  busy,
  onYes,
  onNo,
}: {
  question: string;
  yes: string;
  danger?: boolean;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div role="group" aria-label={question} className="mt-4 space-y-2">
      <p className="text-xs text-foreground/90">{question}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={danger ? "danger" : "primary"} loading={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onNo}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export default function WorkflowsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  // X-Total-Count from GET /workflows: the list itself is page-limited.
  const [total, setTotal] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [previews, setPreviews] = useState<Record<string, Preview>>({});
  const requested = useRef(new Set<string>());
  const nowMs = useNow(loaded, 30_000);

  const refresh = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/workflows");
      if (res.ok) {
        const body = await res.json();
        setWorkflows(Array.isArray(body) ? body : []);
        const totalHeader = res.headers.get("X-Total-Count");
        setTotal(totalHeader ? Number(totalHeader) : null);
        setLoadError(null);
      } else if (res.status === 429 || res.status === 503) {
        setLoadError("The server is busy. Try again in a minute.");
      } else {
        setLoadError(
          "Your workflows could not load. The server may be waking up, so try again in a moment.",
        );
      }
    } catch {
      setLoadError("Your workflows could not load. Check the connection, or try again in a moment.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // refresh() only sets state after `await apiFetch(...)` resolves: the
    // fetch-on-mount idiom, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  // The list endpoint has counts but no graph, so each card's picture comes
  // from one detail request. A failed one just leaves that card without a
  // picture; the counts are still there.
  useEffect(() => {
    let cancelled = false;
    for (const w of workflows.slice(0, PREVIEW_LIMIT)) {
      if (requested.current.has(w.id)) continue;
      requested.current.add(w.id);
      void (async () => {
        try {
          const res = await apiFetch(`/api/v1/workflows/${w.id}`);
          if (!res.ok || cancelled) return;
          const body = await res.json();
          const nodes: MiniInputNode[] = Array.isArray(body?.graph?.nodes) ? body.graph.nodes : [];
          const edges: MiniInputEdge[] = Array.isArray(body?.graph?.edges) ? body.graph.edges : [];
          setPreviews((p) => ({ ...p, [w.id]: { nodes, edges } }));
        } catch {
          requested.current.delete(w.id);
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [workflows]);

  async function createBlank() {
    if (creating) return;
    setCreating(true);
    setNote(null);
    const res = await createWorkflow({
      name: "Untitled workflow",
      description: "",
      graph: BLANK_GRAPH,
    });
    if (res.ok) {
      router.push(`/workflows/${res.id}`);
      return;
    }
    setNote(res.message);
    // Re-enable the button: a silent no-op reads as a dead control.
    setCreating(false);
  }

  // Reuse a saved copy of this example when there is one; otherwise create it.
  // If the list has not loaded (or failed), just create: never block the button.
  async function copyOf(
    example: WorkflowExample,
  ): Promise<{ ok: true; id: string; created: boolean } | { ok: false; message: string }> {
    const existing = loaded
      ? findExampleCopy(example, workflows, previews)
      : null;
    if (existing) return { ok: true, id: existing, created: false };
    const res = await createWorkflow({
      name: example.name,
      description: example.description,
      graph: example.graph,
    });
    return res.ok ? { ok: true, id: res.id, created: true } : res;
  }

  // Open: show the example in the builder (reusing a saved copy if there is one).
  async function openExample(example: WorkflowExample) {
    if (busyKey) return;
    setBusyKey(`open:${example.id}`);
    setNote(null);
    const res = await copyOf(example);
    if (res.ok) {
      router.push(`/workflows/${res.id}`);
      return;
    }
    setNote(`Could not open "${example.name}". ${res.message}`);
    setBusyKey(null);
  }

  // Run on an example: save a copy, start it, watch it on the board.
  async function runExample(example: WorkflowExample) {
    if (busyKey) return;
    setBusyKey(`run:${example.id}`);
    setNote(null);
    const created = await copyOf(example);
    if (!created.ok) {
      setNote(`Could not start "${example.name}". ${created.message}`);
      setBusyKey(null);
      return;
    }
    const run = await runWorkflow(created.id);
    if (run.ok) {
      router.push(`/missions?run=${run.runId}`);
      return;
    }
    // The copy exists even though the run did not start: say so, instead of
    // leaving a mystery card behind.
    setNote(
      created.created
        ? `${run.message} A copy of "${example.name}" was saved to your workflows.`
        : run.message,
    );
    setAsk(null);
    setBusyKey(null);
    void refresh();
  }

  async function runSaved(w: WorkflowSummary) {
    if (busyKey) return;
    setBusyKey(`run:${w.id}`);
    setNote(null);
    const run = await runWorkflow(w.id);
    if (run.ok) {
      router.push(`/missions?run=${run.runId}`);
      return;
    }
    setNote(run.message);
    setAsk(null);
    setBusyKey(null);
  }

  async function deleteWorkflow(w: WorkflowSummary) {
    if (busyKey) return;
    setBusyKey(`delete:${w.id}`);
    setNote(null);
    try {
      const res = await apiFetch(`/api/v1/workflows/${w.id}`, { method: "DELETE" });
      if (res.ok) {
        setAsk(null);
        await refresh();
      } else {
        setNote(`Could not delete "${w.name}". Please try again.`);
      }
    } catch {
      setNote(`Could not delete "${w.name}". Check the connection and try again.`);
    } finally {
      setBusyKey(null);
    }
  }

  const count = total ?? workflows.length;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="workflow" />}
        hue="cyan"
        title="Workflows"
        description="Hand-build a graph of agent steps, wire them together, and run the whole thing as one mission."
      >
        <Button icon="plus" onClick={createBlank} loading={creating}>
          New workflow
        </Button>
      </PageHeader>

      <div aria-live="polite">
        {note && (
          <p
            role="status"
            className="mt-3 rounded-lg border border-hue-amber/35 bg-hue-amber/[0.07] px-3 py-2 text-sm text-foreground/90"
          >
            {note}
          </p>
        )}
      </div>

      {/* A <p>, and a sibling, not a <div> and not a wrapper: e2e finds a
          workflow card with page.locator("div", { hasText: name }).last(),
          which quietly resolves to the wrong element the moment a new div
          encloses the cards. */}
      <p className="mt-4 max-w-3xl text-sm leading-relaxed text-muted">
        A workflow is the saved graph: the <Term k="step">steps</Term> and the arrows saying what
        waits for what. Saving one runs nothing. Press Run and you get a{" "}
        <Term k="mission">mission</Term>, that single execution with its own tasks, results and
        cost, watched on the mission board. The workflow itself stays put, ready to run again
        tomorrow.
      </p>

      <Panel
        title="Start from an example"
        description="Open a finished workflow to read or edit it, or run it straight away. The first time saves a copy to your workflows, and after that it reuses it."
        className="mt-6"
        delay={60}
        hue="cyan"
      >
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {WORKFLOW_EXAMPLES.map((example) => {
            const slugs = uniqueSlugs(example.graph.nodes);
            const approvals = example.graph.nodes.filter((n) => n.needs_approval).length;
            const asking = ask?.kind === "run-example" && ask.id === example.id;
            const busy = busyKey?.endsWith(`:${example.id}`) ?? false;
            return (
              <li key={example.id}>
                {/* An <article>, never a div.af-hover-nav: those are the saved
                    cards, and the e2e card locator must not match these. */}
                <article
                  aria-label={example.name}
                  className="kit-t flex h-full flex-col rounded-xl border border-hairline bg-surface-0 p-4"
                >
                  <MiniGraph
                    nodes={example.graph.nodes}
                    edges={example.graph.edges}
                    className="rounded-lg bg-surface-1"
                  />
                  <h3 className="mt-3 text-sm font-semibold">{example.name}</h3>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-muted">
                    {example.description}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] tabular-nums text-muted">
                      {example.graph.nodes.length} steps
                      {approvals > 0 ? `, ${approvals} needs your OK` : ""}
                    </span>
                    <GlyphRow slugs={slugs} />
                  </div>
                  {asking ? (
                    <Confirm
                      question="Run this now? It starts a real mission."
                      yes="Yes, run it"
                      busy={busyKey === `run:${example.id}`}
                      onYes={() => void runExample(example)}
                      onNo={() => setAsk(null)}
                    />
                  ) : (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        iconRight="arrow-right"
                        disabled={!!busyKey && !busy}
                        loading={busyKey === `open:${example.id}`}
                        onClick={() => void openExample(example)}
                      >
                        Open
                      </Button>
                      <Button
                        size="sm"
                        icon="play"
                        disabled={!!busyKey}
                        onClick={() => setAsk({ kind: "run-example", id: example.id })}
                      >
                        Run
                      </Button>
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel
        title="Your workflows"
        description={
          loaded && workflows.length > 0
            ? `${count} saved. Opening one shows the template. Running it starts a fresh mission every time.`
            : "Saved graphs, not runs. Running one starts a fresh mission every time."
        }
        className="mt-6"
        delay={80}
        hue="cyan"
      >
        {!loaded ? (
          <div
            aria-busy="true"
            aria-label="Loading workflows"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3"
          >
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} height={220} className="rounded-xl" />
            ))}
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-xl border border-hue-red/30 bg-hue-red/[0.05] px-4 py-8 text-center"
          >
            <p className="max-w-md text-sm text-foreground/90">{loadError}</p>
            <Button variant="secondary" icon="refresh" onClick={() => void refresh()}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {workflows.map((w, i) => {
              const preview = previews[w.id];
              const slugs = preview ? uniqueSlugs(preview.nodes) : [];
              const updated = Date.parse(w.updated_at);
              const askedHere = ask?.id === w.id ? ask : null;
              const busy = busyKey?.endsWith(`:${w.id}`) ?? false;
              return (
                <Reveal
                  key={w.id}
                  delay={i * 40}
                  className="af-hover-nav flex flex-col rounded-xl border border-hairline p-4"
                >
                  {preview ? (
                    <MiniGraph
                      nodes={preview.nodes}
                      edges={preview.edges}
                      className="rounded-lg bg-surface-0"
                    />
                  ) : (
                    <Skeleton height={96} className="rounded-lg" />
                  )}
                  <Link
                    href={`/workflows/${w.id}`}
                    className="kit-focus mt-3 rounded text-sm font-semibold transition-colors duration-200 hover:text-accent"
                  >
                    {w.name}
                  </Link>
                  {w.description && (
                    <p className="mt-1 line-clamp-3 flex-1 text-xs leading-relaxed text-muted">
                      {w.description}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] tabular-nums text-muted">
                      {w.node_count} {w.node_count === 1 ? "step" : "steps"}, {w.edge_count}{" "}
                      {w.edge_count === 1 ? "link" : "links"}
                    </span>
                    <GlyphRow slugs={slugs} />
                  </div>
                  <p
                    className="mt-1 text-[11px] text-muted"
                    title={Number.isFinite(updated) ? new Date(updated).toLocaleString() : undefined}
                  >
                    {Number.isFinite(updated) ? `Updated ${relativeTime(updated, nowMs)}` : ""}
                  </p>

                  {askedHere?.kind === "run-saved" ? (
                    <Confirm
                      question="Run this now? It starts a real mission."
                      yes="Yes, run it"
                      busy={busyKey === `run:${w.id}`}
                      onYes={() => void runSaved(w)}
                      onNo={() => setAsk(null)}
                    />
                  ) : askedHere?.kind === "delete" ? (
                    <Confirm
                      question="Delete this workflow? This cannot be undone."
                      yes="Yes, delete"
                      danger
                      busy={busyKey === `delete:${w.id}`}
                      onYes={() => void deleteWorkflow(w)}
                      onNo={() => setAsk(null)}
                    />
                  ) : (
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <LinkButton
                        size="sm"
                        variant="secondary"
                        href={`/workflows/${w.id}`}
                        iconRight="arrow-right"
                      >
                        Open
                      </LinkButton>
                      <Button
                        size="sm"
                        icon="play"
                        disabled={!!busyKey && !busy}
                        onClick={() => setAsk({ kind: "run-saved", id: w.id })}
                      >
                        Run
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto"
                        disabled={!!busyKey && !busy}
                        onClick={() => setAsk({ kind: "delete", id: w.id })}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </Reveal>
              );
            })}
            {workflows.length === 0 && (
              <div className="col-span-full">
                <EmptyState
                  glyph={<Icon name="workflow" className="h-7 w-7" />}
                  title="No workflows yet"
                  description="Open an example above, or build a graph of agent steps from scratch and run it as one mission."
                  action={{
                    onClick: createBlank,
                    disabled: creating,
                    label: creating ? "Creating…" : "Open blank builder",
                  }}
                />
              </div>
            )}
          </div>
        )}
      </Panel>
    </main>
  );
}
