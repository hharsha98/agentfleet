"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Panel } from "@/components/dash/panel";
import { EmptyState } from "@/components/empty-state";
import { Button, LinkButton, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { PageHeader } from "@/components/page-header";
import { apiFetch } from "@/lib/api";
// This sentence used to be declared here. It now lives in lib/glossary.ts
// with the rest of the app's vocabulary and is imported back, so the canvas
// legend, each node's wave tooltip in nodes.tsx, and the Validate success
// line still share ONE wording instead of drifting into three.
import { WAVE_EXPLAINER } from "@/lib/glossary";
import { WORKFLOW_EXAMPLES, type WorkflowExample } from "@/lib/workflow-examples";
import { issueCopy } from "@/lib/workflow-issues";

import { agentDisplayName } from "./format";

import { builderWaveRanks, H_GAP, NODE_H, NODE_W, V_GAP } from "./layout";
import type { BuilderFlowEdge, BuilderFlowNode, BuilderNodeData } from "./types";
import { runWorkflow } from "./workflow-api";

// Lazy + never server-rendered: React Flow touches the DOM during layout,
// and this keeps its chunk out of every other route's bundle. `ssr: false`
// is legal here because this component is already "use client" (verified
// against node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md —
// same idiom as missions/page.tsx:21's FlowCanvas).
const BuilderCanvas = dynamic(() => import("./builder-canvas"), {
  ssr: false,
  loading: () => <p className="pt-24 text-center text-sm text-muted">Loading canvas…</p>,
});

// Server caps from the WorkflowGraphIn contract (apps/api) — mirrored here
// only to grey out controls before a doomed request round-trips. The
// server compiler remains the sole authority; these are advisory.
const MAX_NODES = 40;
const MAX_EDGES = 120;

// New-node placement is a plain grid keyed off a monotonic counter, NOT
// layout.ts's layoutTasks() — that function ranks nodes by run-task
// dependency ordinal, which a hand-built draft graph doesn't have. Builder
// nodes just need "somewhere that doesn't overlap the last node added".
const GRID_COLS = 4;
const GRID_NODE_W = 210;
const GRID_NODE_H = 92;
const GRID_GAP = 48;

// 16px on phones so iOS does not zoom into a focused field.
const inputClass =
  "kit-t kit-focus-inset min-h-10 w-full rounded-lg border border-hairline bg-surface-0 px-3 py-2 text-base outline-none placeholder:text-zinc-500 disabled:opacity-50 sm:text-sm";

const OFFLINE_MESSAGE =
  "The server may be waking up (about 10 to 20 seconds on the hosted demo), or it is not running locally. Reload in a moment.";

// True below the md breakpoint. The canvas needs a mouse or a big screen, so
// phones get a read-only step list instead and never mount React Flow.
function subscribePhone(onChange: () => void) {
  const mq = window.matchMedia("(max-width: 767px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia("(max-width: 767px)").matches,
    () => false,
  );
}

const SELECT_LABEL = "mb-1 block text-xs font-medium text-muted";

type Agent = {
  id: string;
  slug: string;
  name: string;
  // Already served by AgentOut and previously discarded. The palette listed
  // 17 bare names with no indication of what any of them does, so picking
  // one was guesswork — a real run ended up asking Clinical Research to list
  // programming languages purely because it sorts first alphabetically.
  description: string;
};

type GraphNode = {
  id: string;
  agent_slug: string;
  title: string;
  instruction: string;
  needs_approval: boolean;
  position: { x: number; y: number };
};

type GraphEdge = { id: string; source: string; target: string };

type WorkflowGraph = { schema_version: 1; nodes: GraphNode[]; edges: GraphEdge[] };

type WorkflowOut = {
  id: string;
  name: string;
  description: string;
  node_count: number;
  edge_count: number;
  created_at: string;
  updated_at: string;
  graph: WorkflowGraph;
};

type Snapshot = { name: string; description: string; graph: WorkflowGraph };

// Mirrors WorkflowValidationOut / WorkflowIssue / WorkflowTaskPreview from
// apps/api/app/schemas.py exactly — this is the one place that shape gets
// translated into UI state, same split as WorkflowGraph/WorkflowOut above.
type WorkflowIssue = { code: string; message: string; node_ids: string[] };
type WorkflowTaskPreview = {
  ordinal: number;
  title: string;
  agent_slug: string;
  depends_on: number[];
  needs_approval: boolean;
};
type WorkflowValidationOut = {
  ok: boolean;
  errors: WorkflowIssue[];
  warnings: WorkflowIssue[];
  tasks: WorkflowTaskPreview[];
  estimated_waves: number;
};

type Status = "loading" | "ready" | "not-found" | "error";
type SaveState = "idle" | "saving" | "saved" | "error";

// Restricted to the server's `^[A-Za-z0-9_-]{1,64}$` id charset — Date.now
// and Math.random both render in base36 (0-9a-z only), so no separate
// sanitizing step is needed. No nanoid/uuid dependency: none is installed,
// and the plan disallows adding one for this chunk.
function genId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function toGraph(nodes: BuilderFlowNode[], edges: BuilderFlowEdge[]): WorkflowGraph {
  return {
    schema_version: 1,
    nodes: nodes.map((n) => ({
      id: n.id,
      agent_slug: n.data.agentSlug,
      title: n.data.title,
      instruction: n.data.instruction,
      needs_approval: n.data.needsApproval,
      position: n.position,
    })),
    edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
  };
}

function fromGraph(graph: WorkflowGraph): { nodes: BuilderFlowNode[]; edges: BuilderFlowEdge[] } {
  return {
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      type: "builder",
      position: n.position,
      data: {
        agentSlug: n.agent_slug,
        title: n.title,
        instruction: n.instruction,
        needsApproval: n.needs_approval,
      },
    })),
    edges: graph.edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
  };
}

export default function WorkflowBuilder({ workflowId }: { workflowId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [agents, setAgents] = useState<Agent[]>([]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nodes, setNodes] = useState<BuilderFlowNode[]>([]);
  const [edges, setEdges] = useState<BuilderFlowEdge[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nodeSeq, setNodeSeq] = useState(0);

  const [lastSaved, setLastSaved] = useState<Snapshot | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [paletteNote, setPaletteNote] = useState<string | null>(null);

  const [validating, setValidating] = useState(false);
  const [validation, setValidation] = useState<WorkflowValidationOut | null>(null);
  const [validateError, setValidateError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paletteQuery, setPaletteQuery] = useState("");
  const phone = usePhone();

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [wfRes, agentsRes] = await Promise.all([
          apiFetch(`/api/v1/workflows/${workflowId}`),
          apiFetch("/api/v1/agents"),
        ]);
        if (cancelled) return;

        if (wfRes.status === 404 || wfRes.status === 422) {
          setStatus("not-found");
          return;
        }
        if (!wfRes.ok) {
          setLoadError(
            wfRes.status >= 500
              ? OFFLINE_MESSAGE
              : wfRes.status === 429
                ? "The server is busy. Try again in a minute."
                : `Could not load this workflow (error ${wfRes.status}).`,
          );
          setStatus("error");
          return;
        }

        const workflow: WorkflowOut = await wfRes.json();
        if (agentsRes.ok) setAgents(await agentsRes.json());

        const { nodes: loadedNodes, edges: loadedEdges } = fromGraph(workflow.graph);
        setName(workflow.name);
        setDescription(workflow.description);
        setNodes(loadedNodes);
        setEdges(loadedEdges);
        setNodeSeq(loadedNodes.length);
        setLastSaved({
          name: workflow.name,
          description: workflow.description,
          graph: toGraph(loadedNodes, loadedEdges),
        });
        setStatus("ready");
      } catch {
        if (!cancelled) {
          setLoadError(OFFLINE_MESSAGE);
          setStatus("error");
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [workflowId]);

  const currentGraph = useMemo(() => toGraph(nodes, edges), [nodes, edges]);

  const dirty = useMemo(() => {
    if (!lastSaved) return false;
    return (
      name !== lastSaved.name ||
      description !== lastSaved.description ||
      JSON.stringify(currentGraph) !== JSON.stringify(lastSaved.graph)
    );
  }, [name, description, currentGraph, lastSaved]);

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;

  // Wave = which batch a step runs in. Recomputed on every graph edit so the
  // number on each node is live while you wire things up, rather than only
  // appearing as a single "{n} waves" total after a successful Validate (the
  // only place the word used to exist anywhere in the app).
  const waves = useMemo(
    () =>
      builderWaveRanks(
        nodes.map((n) => n.id),
        edges,
      ),
    [nodes, edges],
  );

  // Sets data.invalid on every node named by an error's node_ids (NodeShell
  // paints the red ring off that flag), clearing it everywhere else. Called
  // with `null` to clear all rings — e.g. right before an edit invalidates
  // the last validate result, or when a validate call itself comes back ok.
  function applyInvalidFlags(result: WorkflowValidationOut | null) {
    // id -> the humanized sentence for the FIRST error naming that node.
    // Errors are ordered by the compiler's own check sequence (duplicate_id,
    // empty, self_loop, dangling_edge, unknown_agent, cycle) and it raises on
    // the first failure, so in practice there is exactly one — but keeping
    // the first-wins rule makes the tooltip deterministic regardless.
    const reasonById = new Map<string, string>();
    if (result && !result.ok) {
      for (const err of result.errors) {
        for (const id of err.node_ids) {
          if (!reasonById.has(id)) reasonById.set(id, issueCopy(err.code).sentence);
        }
      }
    }
    setNodes((prev) =>
      prev.map((n) => {
        const invalid = reasonById.has(n.id);
        const invalidReason = reasonById.get(n.id);
        if ((n.data.invalid ?? false) === invalid && n.data.invalidReason === invalidReason) {
          return n;
        }
        return { ...n, data: { ...n.data, invalid, invalidReason } };
      }),
    );
  }

  // Any edit to the graph can make a previous validate/run result stale
  // (fixing the cycle that was just flagged, for instance), so every
  // mutator below calls this first — never leave a red ring or an old
  // error message pointing at a graph that no longer exists.
  function clearValidationResult() {
    setValidation(null);
    setValidateError(null);
    setRunError(null);
    applyInvalidFlags(null);
  }

  function addNode(agent: Agent) {
    if (nodes.length >= MAX_NODES) {
      setPaletteNote(`Max ${MAX_NODES} nodes reached.`);
      return;
    }
    setPaletteNote(null);
    clearValidationResult();
    const idx = nodeSeq;
    setNodeSeq(idx + 1);
    const col = idx % GRID_COLS;
    const row = Math.floor(idx / GRID_COLS);
    const node: BuilderFlowNode = {
      id: genId("n"),
      type: "builder",
      position: { x: col * (GRID_NODE_W + GRID_GAP), y: row * (GRID_NODE_H + GRID_GAP) },
      data: {
        agentSlug: agent.slug,
        title: agent.name,
        instruction: "",
        needsApproval: false,
      },
    };
    setNodes((prev) => [...prev, node]);
    setSelectedId(node.id);
  }

  // Fills the CURRENT canvas from a curated example (lib/workflow-examples.ts)
  // and marks it dirty — it deliberately does NOT create a second workflow.
  // The /workflows page's example row does the create-then-navigate version;
  // this one is for the empty canvas you are already standing in, so "load an
  // example to see how this works" costs one click and no stray records.
  //
  // Only offered while the canvas is empty (see the overlay below), which is
  // also what makes it safe to replace state wholesale: there is nothing of
  // the user's to destroy, and the example's fixed node ids can't collide.
  function loadExample(example: WorkflowExample) {
    const { nodes: exampleNodes, edges: exampleEdges } = fromGraph(example.graph);
    clearValidationResult();
    setPaletteNote(null);
    setNodes(exampleNodes);
    setEdges(exampleEdges);
    setNodeSeq(exampleNodes.length);
    setSelectedId(exampleNodes[0]?.id ?? null);
    // Never clobber a name the user actually typed. "Untitled workflow" is
    // the placeholder the /workflows page's createBlank() writes, so it
    // counts as unset for this purpose.
    if (!name.trim() || name === "Untitled workflow") setName(example.name);
    if (!description.trim()) setDescription(example.description);
  }

  // OPT-IN only, wired to a button the user has to press. Never called from an
  // effect or from any edit path: graph.nodes[].position is persisted user
  // data, and silently rearranging someone's canvas because they added an
  // edge is hostile — they placed those boxes on purpose.
  //
  // Same column/row math as layoutTasks() in layout.ts, so an arranged
  // builder graph and the run DAG for the same workflow read identically.
  function arrangeByWave() {
    // A loop means builderWaveRanks() produced no usable ordering, so there
    // are no columns to arrange into. Deliberately no clearValidationResult()
    // here either: this only moves boxes, and positions are invisible to the
    // compiler — exactly like dragging a node, which also leaves the last
    // validate result standing.
    if (waves.hasCycle || nodes.length === 0) return;
    const byRank = new Map<number, string[]>();
    for (const n of nodes) {
      const rank = waves.rankById[n.id] ?? 0;
      const group = byRank.get(rank);
      if (group) group.push(n.id);
      else byRank.set(rank, [n.id]);
    }
    const nextPosition = new Map<string, { x: number; y: number }>();
    let minY = 0;
    for (const [rank, ids] of byRank) {
      ids.forEach((id, i) => {
        // Each column is centred on y=0 so a fan-in step lines up with the
        // middle of the steps feeding it — same expression as layoutTasks().
        const y = i * (NODE_H + V_GAP) - ((ids.length - 1) * (NODE_H + V_GAP)) / 2;
        if (y < minY) minY = y;
        nextPosition.set(id, { x: rank * (NODE_W + H_GAP), y });
      });
    }
    // …then shift the whole thing back into positive space. layoutTasks() can
    // leave negative y because the run DAG calls fitView right after; the
    // builder deliberately never moves the viewport on a data change, so a
    // node at y=-116 would simply scroll off the top of the canvas and look
    // like "Arrange by wave" lost a step.
    setNodes((prev) =>
      prev.map((n) => {
        const position = nextPosition.get(n.id);
        return position ? { ...n, position: { x: position.x, y: position.y - minY } } : n;
      }),
    );
  }

  function updateSelectedNode(patch: Partial<BuilderNodeData>) {
    if (!selectedId) return;
    clearValidationResult();
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedId ? { ...n, data: { ...n.data, ...patch } } : n)),
    );
  }

  function deleteNode(nodeId: string) {
    deleteNodes([nodeId]);
  }

  // Bulk form, because React Flow's Backspace/Delete can remove a multi-
  // selection in one go. Same orphan-edge cleanup the single-node Inspector
  // button always did: drop the nodes AND every edge touching them, so the
  // graph can never be saved with a dangling_edge the compiler would reject.
  function deleteNodes(nodeIds: string[]) {
    if (nodeIds.length === 0) return;
    const doomed = new Set(nodeIds);
    clearValidationResult();
    setNodes((prev) => prev.filter((n) => !doomed.has(n.id)));
    setEdges((prev) => prev.filter((e) => !doomed.has(e.source) && !doomed.has(e.target)));
    setSelectedId((cur) => (cur !== null && doomed.has(cur) ? null : cur));
  }

  // THE one place an edge is allowed to come into existence, and therefore
  // the one place the rules live. Both creation paths call it:
  //   - the Inspector's "Connect to →" select, via connectTo() below
  //   - dragging from a node's right dot to another node's left dot, via
  //     BuilderCanvas's onConnect
  //
  // React Flow ships its own addEdge() helper that appends a Connection to an
  // edge array. Calling THAT from onConnect is exactly the bypass the old
  // `nodesConnectable={false}` comment was worried about — it would create
  // edges without any of the four guards below. It is deliberately not used.
  function addEdge(sourceId: string, targetId: string) {
    if (!canConnect(sourceId, targetId)) return;
    clearValidationResult();
    setEdges((prev) => [...prev, { id: genId("e"), source: sourceId, target: targetId }]);
  }

  // The guards as a pure predicate so the canvas can also grey out illegal
  // targets mid-drag, instead of letting the user drop an edge that silently
  // evaporates. Kept in sync with addEdge by construction: addEdge calls it.
  function canConnect(sourceId: string, targetId: string): boolean {
    if (!sourceId || !targetId) return false;
    if (sourceId === targetId) return false; // no self-loop (compiler: self_loop)
    if (edges.some((e) => e.source === sourceId && e.target === targetId)) return false; // no duplicate
    if (edges.length >= MAX_EDGES) return false;
    return true;
  }

  function connectTo(targetId: string) {
    if (!selectedId) return;
    addEdge(selectedId, targetId);
  }

  function deleteEdge(edgeId: string) {
    deleteEdges([edgeId]);
  }

  function deleteEdges(edgeIds: string[]) {
    if (edgeIds.length === 0) return;
    const doomed = new Set(edgeIds);
    clearValidationResult();
    setEdges((prev) => prev.filter((e) => !doomed.has(e.id)));
  }

  // Returns whether the workflow is saved (either it was already clean, or
  // this PUT succeeded) — validate()/run() need that boolean rather than
  // re-reading `dirty`, which is a stale closure by the time an awaited
  // save() resolves and lastSaved has actually changed.
  async function save(): Promise<boolean> {
    if (!dirty) return true;
    if (saveState === "saving") return false;
    setSaveState("saving");
    setSaveError(null);
    try {
      const graph = currentGraph;
      const res = await apiFetch(`/api/v1/workflows/${workflowId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description, graph }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setSaveError(body.detail ?? `Save failed (${res.status})`);
        setSaveState("error");
        return false;
      }
      setLastSaved({ name, description, graph });
      setSaveState("saved");
      return true;
    } catch {
      setSaveError("Couldn't reach the server. Please try again.");
      setSaveState("error");
      return false;
    }
  }

  // Validate reads the PERSISTED graph server-side, so an unsaved edit
  // would silently validate stale data — save first whenever dirty rather
  // than let that happen. This is also what makes the demo beat work: wire
  // up a cycle (dirty), click Validate, and the save-then-validate chain
  // still lights up the offending nodes in one click.
  async function validate() {
    if (validating) return;
    setValidateError(null);
    if (dirty) {
      const saved = await save();
      if (!saved) {
        setValidateError("Save failed. Fix the error above, then try Validate again.");
        return;
      }
    }
    setValidating(true);
    try {
      const res = await apiFetch(`/api/v1/workflows/${workflowId}/validate`, { method: "POST" });
      if (res.ok) {
        const result: WorkflowValidationOut = await res.json();
        setValidation(result);
        applyInvalidFlags(result);
      } else {
        const body = await res.json().catch(() => ({}));
        setValidateError(
          typeof body.detail === "string" ? body.detail : `Validate failed (${res.status})`,
        );
        setValidation(null);
        applyInvalidFlags(null);
      }
    } catch {
      setValidateError("Couldn't reach the server. Please try again.");
      setValidation(null);
      applyInvalidFlags(null);
    }
    setValidating(false);
  }

  // Same never-run-a-stale-graph rule as validate(): save first if dirty.
  // On success, navigate straight to the new mission; on a 422 (the graph
  // failed to compile — e.g. a cycle) surface the compiler's message
  // instead of navigating anywhere.
  async function run() {
    if (running) return;
    setRunError(null);
    if (dirty) {
      const saved = await save();
      if (!saved) {
        setRunError("Save failed. Fix the error above, then try Run again.");
        return;
      }
    }
    setRunning(true);
    const result = await runWorkflow(workflowId);
    if (result.ok) {
      router.push(`/missions?run=${result.runId}`);
      return;
    }
    setRunError(result.message);
    setRunning(false);
  }

  if (status === "loading") {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div aria-busy="true" aria-label="Loading workflow" className="space-y-4 pt-6">
          <Skeleton height={56} width="40%" />
          <Skeleton height={96} className="rounded-xl" />
          <Skeleton height={420} className="rounded-xl" />
        </div>
      </main>
    );
  }

  if (status === "not-found") {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <EmptyState
          glyph={<Icon name="workflow" className="h-7 w-7" />}
          title="Workflow not found"
          description="It may have been deleted, or belongs to a different account."
          action={{ href: "/workflows", label: "Back to workflows" }}
        />
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <EmptyState
          glyph={<Icon name="workflow" className="h-7 w-7" />}
          title="Couldn't load this workflow"
          description={loadError ?? OFFLINE_MESSAGE}
          action={{ href: "/workflows", label: "Back to workflows" }}
        />
      </main>
    );
  }

  const otherNodes = selectedNode ? nodes.filter((n) => n.id !== selectedNode.id) : [];
  const outgoingEdges = selectedNode ? edges.filter((e) => e.source === selectedNode.id) : [];
  const filteredAgents = agents.filter((a) => {
    const q = paletteQuery.trim().toLowerCase();
    return !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q);
  });
  const busyElsewhere = saveState === "saving";

  function issueRow(i: number, w: WorkflowIssue, tone: "error" | "warning") {
    const copy = issueCopy(w.code);
    const first = w.node_ids.find((id) => nodes.some((n) => n.id === id));
    return (
      <li key={i} className="text-xs leading-snug" title={w.message}>
        <span className={tone === "error" ? "text-danger-soft" : "text-warn-soft"}>{copy.sentence}</span>{" "}
        <span
          className="font-mono text-[10px] text-muted"
        >
          {w.code}
        </span>
        <span className="mt-0.5 block text-muted">Fix: {copy.fix}</span>
        {first && !phone && (
          <button
            type="button"
            onClick={() => setSelectedId(first)}
            className="kit-focus mt-1 rounded text-[11px] text-[var(--accent-soft)] underline underline-offset-2"
          >
            Show this step
          </button>
        )}
      </li>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="workflow" />}
        hue="cyan"
        title="Workflow builder"
        description="Click an agent to add a step. Drag from a step's right dot to another step's left dot to make the second one wait for the first. Then Save, and Validate before you run it."
      >
        <LinkButton href="/workflows" variant="ghost">
          ← All workflows
        </LinkButton>
      </PageHeader>

      <div className="af-card mt-6 flex flex-col gap-4 rounded-xl border border-hairline bg-surface-1 p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Workflow name"
            aria-label="Workflow name"
            maxLength={120}
            className={`${inputClass} font-medium`}
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            aria-label="Workflow description"
            maxLength={1000}
            className={inputClass}
          />
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              icon="check"
              onClick={validate}
              disabled={validating || busyElsewhere}
            >
              {validating ? "Validating…" : "Validate"}
            </Button>
            <Button icon="play" onClick={run} disabled={running || busyElsewhere}>
              {running ? "Starting…" : "Run"}
            </Button>
            {/* Still disabled when clean: pressing it would PUT an identical
                graph for nothing. But a greyed button labelled "Save" on
                arrival reads as broken, so when there is nothing to save it
                says exactly that instead. NOT the word "Saved": the status
                line below already renders that, and e2e/workflows.spec.ts
                does getByText("Saved", { exact: true }), so a second exact
                match would be a Playwright strict-mode violation. */}
            <Button
              variant={dirty ? "primary" : "secondary"}
              onClick={save}
              disabled={!dirty || busyElsewhere}
            >
              {saveState === "saving" ? "Saving…" : dirty ? "Save" : "No changes to save"}
            </Button>
          </div>
          <span aria-live="polite" className="min-h-4 text-xs text-muted sm:text-right">
            {saveState === "saving" && "Saving…"}
            {saveState === "saved" && !dirty && "Saved"}
            {saveState === "error" && (saveError ?? "Save failed. Please try again.")}
            {saveState !== "saving" && saveState !== "error" && dirty && "Unsaved changes"}
          </span>
          {/* Validate and Run both read the PERSISTED graph server-side, so
              they save first whenever there are unsaved edits. Say so. */}
          <span className="text-[11px] text-muted sm:text-right">
            Validate and Run save your changes first.
          </span>
        </div>
      </div>

      <div aria-live="polite">
        {(validation || validateError || runError) && (
          <div className="mt-4 space-y-3 rounded-xl border border-hairline bg-surface-1 p-4">
            {validateError && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-hue-red/30 bg-hue-red/10 px-3 py-2 text-sm text-danger-soft"
              >
                <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
                {validateError}
              </p>
            )}
            {runError && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-hue-red/30 bg-hue-red/10 px-3 py-2 text-sm text-danger-soft"
              >
                <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="font-medium">Run failed.</span> {runError}
                </span>
              </p>
            )}

            {/* Findings: a plain sentence, the concrete fix, and the raw code
                kept visible in small mono (for anyone searching the codebase,
                and because e2e/workflows.spec.ts asserts
                getByText(/empty_instruction/)). The compiler's own wording is
                the row's hover title. */}
            {validation && !validation.ok && (
              <div>
                {/* The count sits in its own <span> so its text is EXACTLY
                    "1 error": e2e asserts getByText("1 error", { exact: true })
                    and Playwright keeps only the innermost match. */}
                <p className="text-sm font-medium text-danger-soft">
                  <span>
                    {validation.errors.length} error{validation.errors.length === 1 ? "" : "s"}
                  </span>
                  . Nothing will run until this is fixed.
                </p>
                <ul className="mt-2 space-y-2">
                  {validation.errors.map((e, i) => issueRow(i, e, "error"))}
                </ul>
              </div>
            )}

            {validation && validation.warnings.length > 0 && (
              <div>
                {/* Same exact-text contract: getByText("1 warning", { exact: true }). */}
                <p className="text-sm font-medium text-warn-soft">
                  <span>
                    {validation.warnings.length} warning{validation.warnings.length === 1 ? "" : "s"}
                  </span>
                  . This still runs, but check it.
                </p>
                <ul className="mt-2 space-y-2">
                  {validation.warnings.map((w, i) => issueRow(i, w, "warning"))}
                </ul>
              </div>
            )}

            {/* Keeps the leading word "Valid" (e2e asserts getByText(/^Valid\b/))
                and says what that means, defining "wave" instead of dropping
                the term on the user. */}
            {validation && validation.ok && (
              <p className="flex items-start gap-2 text-sm leading-snug text-ok-soft">
                <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Valid{validation.warnings.length > 0 ? ", with the warnings above" : ""}. This
                  compiles into {validation.tasks.length} step
                  {validation.tasks.length === 1 ? "" : "s"} running in {validation.estimated_waves}{" "}
                  wave
                  {validation.estimated_waves === 1 ? "" : "s"}.{" "}
                  <span className="text-muted">{WAVE_EXPLAINER}</span>
                </span>
              </p>
            )}
          </div>
        )}
      </div>

      {phone ? (
        <StepList nodes={nodes} edges={edges} rankById={waves.rankById} hasCycle={waves.hasCycle} />
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-[220px_1fr_300px]">
          <Panel title="Agents" description="Click to add to the canvas.">
            <label htmlFor="palette-filter" className="sr-only">
              Filter agents
            </label>
            <input
              id="palette-filter"
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              placeholder={`Filter ${agents.length} agents…`}
              className={`${inputClass} mb-2`}
            />
            {/* data-testid, not a class chain: e2e/workflows.spec.ts addresses
                the palette by this hook so a restyle cannot break it. */}
            <ul
              data-testid="agent-palette"
              className="space-y-1.5 lg:max-h-[480px] lg:overflow-y-auto lg:pr-0.5"
            >
              {filteredAgents.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => addNode(a)}
                    disabled={nodes.length >= MAX_NODES}
                    title={a.description || a.name}
                    className="kit-t kit-focus kit-press flex min-h-10 w-full cursor-pointer flex-col gap-0.5 rounded-lg border border-hairline px-2.5 py-2 text-left text-sm hover:border-accent/40 hover:bg-accent/5 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span className="flex items-center gap-2">
                      <AgentGlyph slug={a.slug} name={a.name} size="xs" />
                      <span className="min-w-0 leading-snug">{a.name}</span>
                      <Icon name="plus" className="ml-auto h-3.5 w-3.5 shrink-0 text-muted" />
                    </span>
                    {a.description && (
                      <span className="line-clamp-2 text-[11px] leading-snug text-muted">
                        {a.description}
                      </span>
                    )}
                  </button>
                </li>
              ))}
              {agents.length === 0 && (
                <li className="text-xs text-muted">No agents yet. Create one first.</li>
              )}
              {agents.length > 0 && filteredAgents.length === 0 && (
                <li className="text-xs text-muted">No agent matches &ldquo;{paletteQuery}&rdquo;.</li>
              )}
            </ul>
            {paletteNote && <p className="mt-2 text-xs text-muted">{paletteNote}</p>}
          </Panel>

          {/* Hand-rolled chrome instead of <Panel> (which wraps children in
              <Reveal>, animating a transform). A transformed ancestor breaks
              getBoundingClientRect during the reveal, which React Flow reads
              for drag coordinates and fitView. */}
          <div className="flex flex-col gap-2">
            {/* `relative` (a containing block, NOT a transform) so the empty
                state can sit over the canvas without disturbing React Flow. */}
            <div className="relative h-[560px] rounded-xl border border-hairline p-4">
              <BuilderCanvas
                nodes={nodes}
                edges={edges}
                selectedId={selectedId}
                waveByNodeId={waves.rankById}
                waveUnknown={waves.hasCycle}
                onNodesUpdate={setNodes}
                onEdgesUpdate={setEdges}
                onSelectNode={setSelectedId}
                onConnectNodes={addEdge}
                canConnect={canConnect}
                onDeleteNodes={deleteNodes}
                onDeleteEdges={deleteEdges}
              />

              {/* Zero-node state: read the three steps, or load a finished
                  example. pointer-events-none on the backdrop keeps the canvas
                  pannable; the card itself re-enables them. */}
              {nodes.length === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
                  <div className="pointer-events-auto max-w-sm rounded-xl border border-hairline bg-background/95 p-4 text-center">
                    <p className="text-sm font-medium">Start your first workflow</p>
                    <ol className="mt-3 space-y-1.5 text-left text-xs text-muted">
                      <li>1. Click an agent on the left to add a step.</li>
                      <li>
                        2. Drag from a step&apos;s <span className="text-accent">right dot</span> to
                        another step&apos;s <span className="text-accent">left dot</span> to make the
                        second one wait for the first.
                      </li>
                      <li>3. Save, then Validate to check the graph before running it.</li>
                    </ol>
                    <p className="mt-3 text-left text-xs text-muted">
                      Or load a finished example into this canvas:
                    </p>
                    <div className="mt-2 flex flex-wrap justify-start gap-1.5">
                      {WORKFLOW_EXAMPLES.map((example) => (
                        <button
                          key={example.id}
                          type="button"
                          onClick={() => loadExample(example)}
                          title={example.description}
                          className="kit-t kit-focus kit-press min-h-8 cursor-pointer rounded-lg border border-hairline px-2.5 py-1 text-[11px] hover:border-accent/40 hover:bg-accent/5"
                        >
                          {example.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Canvas legend: defines "wave" and names the gestures that were
                previously undiscoverable (dragging between dots, Backspace). */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="max-w-md text-[11px] leading-snug text-muted">
                {WAVE_EXPLAINER}{" "}
                {waves.hasCycle
                  ? "Wave numbers show a question mark because these steps form a loop."
                  : `This graph needs ${waves.waveCount} wave${waves.waveCount === 1 ? "" : "s"}.`}{" "}
                Select a step or a connection and press Backspace to delete it.
              </p>
              {/* Opt-in, never automatic: node positions are saved user data. */}
              <Button
                size="sm"
                variant="secondary"
                onClick={arrangeByWave}
                disabled={nodes.length === 0 || waves.hasCycle}
                title="Moves every step into a column for its wave. Changes positions only. You still have to Save."
              >
                Arrange by wave
              </Button>
            </div>
          </div>

          <Panel title="Inspector" description="Edit the selected node.">
            {selectedNode ? (
              <div className="space-y-3">
                <div>
                  <label htmlFor="insp-title" className={SELECT_LABEL}>
                    Title
                  </label>
                  <input
                    id="insp-title"
                    value={selectedNode.data.title}
                    onChange={(e) => updateSelectedNode({ title: e.target.value })}
                    maxLength={200}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="insp-agent" className={SELECT_LABEL}>
                    Agent
                  </label>
                  <select
                    id="insp-agent"
                    value={selectedNode.data.agentSlug}
                    onChange={(e) => updateSelectedNode({ agentSlug: e.target.value })}
                    className={inputClass}
                  >
                    {agents.map((a) => (
                      <option key={a.slug} value={a.slug}>
                        {a.name}
                      </option>
                    ))}
                    {!agents.some((a) => a.slug === selectedNode.data.agentSlug) && (
                      <option value={selectedNode.data.agentSlug}>
                        {selectedNode.data.agentSlug}
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="insp-instruction" className={SELECT_LABEL}>
                    Instruction
                  </label>
                  <textarea
                    id="insp-instruction"
                    value={selectedNode.data.instruction}
                    onChange={(e) => updateSelectedNode({ instruction: e.target.value })}
                    maxLength={8000}
                    rows={5}
                    className={inputClass}
                  />
                  {selectedNode.data.instruction.trim() === "" && (
                    <p className="mt-1 text-[11px] leading-snug text-warn-soft">
                      No instruction yet. The agent will only see the title and may just ask for
                      clarification instead of doing the work.
                    </p>
                  )}
                </div>

                <label className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="kit-focus h-4 w-4 accent-[var(--accent)]"
                    checked={selectedNode.data.needsApproval}
                    onChange={(e) => updateSelectedNode({ needsApproval: e.target.checked })}
                  />
                  Needs approval
                </label>

                <div>
                  {/* Still load-bearing now that drag-to-connect works: React
                      Flow's handle drag is mouse-only, so this select is the
                      keyboard and screen-reader path to create an edge. Both
                      paths call the same addEdge(source, target), so they
                      cannot disagree about what is a legal edge. */}
                  <label htmlFor="insp-connect" className={SELECT_LABEL}>
                    Connect to
                  </label>
                  <select
                    id="insp-connect"
                    data-testid="connect-select"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) connectTo(e.target.value);
                    }}
                    disabled={otherNodes.length === 0 || edges.length >= MAX_EDGES}
                    className={inputClass}
                  >
                    <option value="">Choose a node…</option>
                    {otherNodes.map((n) => (
                      <option
                        key={n.id}
                        value={n.id}
                        disabled={edges.some(
                          (e) => e.source === selectedNode.id && e.target === n.id,
                        )}
                      >
                        {n.data.title || "Untitled step"}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] leading-snug text-muted">
                    Or drag from this step&apos;s right dot on the canvas to another step&apos;s left
                    dot. Same result.
                  </p>
                </div>

                {outgoingEdges.length > 0 && (
                  <div data-testid="outgoing-edges">
                    <p className="mb-1 text-xs font-medium text-muted">Outgoing edges</p>
                    <ul className="space-y-1">
                      {outgoingEdges.map((e) => {
                        const target = nodes.find((n) => n.id === e.target);
                        return (
                          <li key={e.id} className="flex items-center justify-between gap-2 text-xs">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <Icon name="arrow-right" className="h-3.5 w-3.5 shrink-0 text-muted" />
                              <span className="truncate">{target?.data.title ?? e.target}</span>
                            </span>
                            <Button size="sm" variant="ghost" onClick={() => deleteEdge(e.id)}>
                              Remove
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                <Button
                  variant="secondary"
                  icon="trash"
                  className="w-full"
                  onClick={() => deleteNode(selectedNode.id)}
                >
                  Delete node
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted">Select a node on the canvas to edit it.</p>
            )}
          </Panel>
        </div>
      )}
    </main>
  );
}

// Phones get this instead of the canvas: every step in run order, who does
// it, what it waits for, and whether it stops for approval. Read only, since
// drawing a graph needs a mouse or a bigger screen. Validate and Run stay in
// the bar above, so a workflow can still be checked and started from a phone.
function StepList({
  nodes,
  edges,
  rankById,
  hasCycle,
}: {
  nodes: BuilderFlowNode[];
  edges: BuilderFlowEdge[];
  rankById: Record<string, number>;
  hasCycle: boolean;
}) {
  const ordered = [...nodes].sort(
    (a, b) => (hasCycle ? 0 : (rankById[a.id] ?? 0) - (rankById[b.id] ?? 0)),
  );
  const titleOf = (id: string) => nodes.find((n) => n.id === id)?.data.title || "Untitled step";
  return (
    <section aria-label="Steps" className="mt-6">
      <p className="rounded-lg border border-hairline bg-surface-1 px-3 py-2 text-xs leading-relaxed text-muted">
        Editing the graph needs a larger screen. You can still Validate and Run from here.
      </p>
      {ordered.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-hairline p-6 text-center text-sm text-muted">
          No steps yet. Open this workflow on a laptop to add some.
        </p>
      ) : (
        <ol className="mt-3 space-y-2">
          {ordered.map((n, i) => {
            const waitsFor = edges.filter((e) => e.target === n.id).map((e) => titleOf(e.source));
            const agent = agentDisplayName(n.data.agentSlug);
            return (
              <li key={n.id} className="rounded-xl border border-hairline bg-surface-1 p-3">
                <div className="flex items-start gap-3">
                  <AgentGlyph slug={n.data.agentSlug} name={agent} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      <span className="tabular-nums text-muted">{i + 1}. </span>
                      {n.data.title || "Untitled step"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {agent}
                      {hasCycle ? "" : `, wave ${(rankById[n.id] ?? 0) + 1}`}
                      {n.data.needsApproval ? (
                        <span className="ml-1.5 rounded-full border border-hue-amber/40 px-1.5 py-0.5 text-[11px] font-medium text-hue-amber">
                          Needs approval
                        </span>
                      ) : null}
                    </p>
                    {waitsFor.length > 0 && (
                      <p className="mt-1 text-xs text-muted">Waits for: {waitsFor.join(", ")}</p>
                    )}
                    {n.data.instruction.trim() ? (
                      <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-foreground/80">
                        {n.data.instruction}
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs text-warn-soft">No instruction yet.</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
