"use client";

// The workflow builder page: a toolbar, a big calm canvas (a step list on a
// phone), a side panel for the selected step, and a plain-words strip that says
// what runs when. This file only wires the parts together. The graph and its
// undo history live in use-workflow-draft, the server calls in
// use-workflow-session, and every change to the graph is a tested function in
// graph-model.ts.

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { Button, Drawer, LinkButton, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, Room, TourButton, type OverflowItem } from "@/components/room";
import { apiFetch } from "@/lib/api";
import { forget } from "@/lib/trail";

import { AgentPicker } from "./agent-picker";
import { BUILDER_TOUR } from "./builder-tour";
import { BuilderToolbar, saveStatusKind } from "./builder-toolbar";
import type { CanvasApi } from "./builder-canvas";
import { CheckPanel } from "./check-panel";
import { ConfirmDialog } from "./confirm-dialog";
import { EmptyStarters } from "./empty-starters";
import {
  MAX_NODES,
  addStep,
  connect,
  disconnect,
  genId,
  moveSteps,
  nodeById,
  openBlanks,
  orderSteps,
  patchStep,
  removeSteps,
  setInput,
  swapStepContent,
  tidy,
  type Point,
  type StepPatch,
} from "./graph-model";
import { Inspector } from "./inspector";
import { OrderStrip } from "./order-strip";
import { orderSentence } from "./order-sentence";
import { PhoneEditor } from "./phone-editor";
import { buildStarter, type Starter } from "./starters";
import { StepForm } from "./step-form";
import { ringReasons } from "./check-logic";
import { useWorkflowDraft } from "./use-workflow-draft";
import { usePhone } from "./use-phone";
import { OFFLINE_MESSAGE, useWorkflowSession } from "./use-workflow-session";
import type { PickerAgent } from "./agent-copy";
import styles from "./builder.module.css";

// Lazy and never server-rendered: React Flow measures the DOM, and this keeps
// its chunk out of every other route.
const BuilderCanvas = dynamic(() => import("./builder-canvas"), {
  ssr: false,
  loading: () => <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">Loading the canvas…</p>,
});

type PickerState =
  | { mode: "add"; afterId: string | null; at?: Point; left?: number; top?: number }
  | { mode: "change"; stepId: string };

type ViewRequest = { kind: "fit" | "focus" | "reveal"; id?: string; n: number };

const PANEL_WIDTH = 352 + 28;

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

export default function WorkflowBuilder({
  workflowId,
  exampleId = null,
}: {
  /** The saved workflow to edit, or null for a new one that is not saved yet. */
  workflowId: string | null;
  /** A new workflow can start as a copy of one of the examples. */
  exampleId?: string | null;
}) {
  const router = useRouter();
  const draft = useWorkflowDraft();
  const session = useWorkflowSession(draft, workflowId, exampleId);
  const phone = usePhone();
  const { graph, selectedId, apply, select } = draft;
  const { nameOf } = session;

  const order = useMemo(() => orderSteps(graph), [graph]);
  const sentence = useMemo(() => orderSentence(graph, nameOf), [graph, nameOf]);
  const problems = useMemo(() => ringReasons(session.check), [session.check]);
  const selected = nodeById(graph, selectedId);

  const canvasApi = useRef<CanvasApi | null>(null);
  const [view, setView] = useState<ViewRequest | null>(null);
  const request = useCallback((kind: ViewRequest["kind"], id?: string) => setView((v) => ({ kind, id, n: (v?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!view) return;
    const api = canvasApi.current;
    if (!api) return;
    if (view.kind === "fit") api.fit();
    else if (view.id) (view.kind === "focus" ? api.focusStep : api.reveal)(view.id);
  }, [view]);

  const [picker, setPicker] = useState<PickerState | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pickerBox = useRef<HTMLDivElement>(null);
  const canvasBox = useRef<HTMLDivElement>(null);
  const [showDescription, setShowDescription] = useState(false);
  const [askRun, setAskRun] = useState(false);
  const blanks = useMemo(() => openBlanks(graph), [graph]);
  const [leaving, setLeaving] = useState(false);
  const [deleting, setDeleting] = useState<"ask" | "busy" | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const leavingRef = useRef(false);

  // On a computer the builder is exactly one screen: whatever is left below the
  // site header, toolbar, canvas and order sentence share. More content (a
  // check result, an open list) simply makes the page scroll.
  const fitRef = useRef<HTMLDivElement>(null);
  const [fitTop, setFitTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    function measure() {
      const el = fitRef.current;
      if (el) setFitTop(Math.round(el.getBoundingClientRect().top + window.scrollY));
    }
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [session.status, phone]);
  const fitStyle: CSSProperties | undefined =
    phone || fitTop === null ? undefined : { minHeight: `max(560px, calc(100svh - ${fitTop}px - 16px))` };

  const atLimit = graph.nodes.length >= MAX_NODES;

  // --- the picker ------------------------------------------------------------
  const openAdd = useCallback(
    (afterId: string | null, extra: { at?: Point; left?: number; top?: number } = {}) => {
      opener.current = document.activeElement as HTMLElement | null;
      setPicker({ mode: "add", afterId, ...extra });
    },
    [],
  );
  const closePicker = useCallback((restoreFocus = true) => {
    setPicker(null);
    if (restoreFocus) window.setTimeout(() => opener.current?.focus?.(), 0);
  }, []);

  function pickAgent(agent: PickerAgent) {
    if (!picker) return;
    if (picker.mode === "add") {
      const id = genId("n");
      apply((g) => addStep(g, { agent_slug: agent.slug, title: agent.name }, { id, afterId: picker.afterId, at: picker.at }).graph);
      select(id);
      request("reveal", id);
    } else {
      const stepId = picker.stepId;
      apply((g) => {
        const node = nodeById(g, stepId);
        if (!node) return g;
        // A step still carrying its agent's name as its own name follows the new agent.
        const title = node.title.trim();
        const follows = title === "" || title === nameOf(node.agent_slug);
        return patchStep(g, stepId, { agent_slug: agent.slug, ...(follows ? { title: agent.name } : {}) });
      });
    }
    closePicker(true);
  }

  // Click outside the floating picker closes it.
  useEffect(() => {
    if (!picker || phone) return;
    function onDown(e: PointerEvent) {
      const t = e.target as HTMLElement;
      if (pickerBox.current?.contains(t) || t.closest("[data-picker-opener]")) return;
      setPicker(null);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [picker, phone]);

  // --- changes to the graph --------------------------------------------------
  const patch = useCallback((id: string, p: StepPatch, key?: string) => apply((g) => patchStep(g, id, p), key), [apply]);
  const toggleInput = useCallback((target: string, source: string, on: boolean) => apply((g) => setInput(g, target, source, on)), [apply]);
  const remove = useCallback(
    (ids: string[]) => {
      apply((g) => removeSteps(g, ids));
    },
    [apply],
  );

  function applyStarter(s: Starter) {
    if (s.id === "one-step") {
      openAdd(null);
      return;
    }
    const known = session.agents.length > 0 ? session.agents.map((a) => a.slug) : s.slugs.concat(s.steps.map((x) => x.slug));
    const built = buildStarter(s, known);
    if (built.nodes.length === 0) {
      openAdd(null);
      return;
    }
    apply(() => built);
    if (!session.name.trim()) session.setName(s.title);
    select(null);
    request("fit");
  }

  function tidyUp() {
    apply((g) => tidy(g).graph);
    request("fit");
  }

  function moveOnPhone(id: string, dir: -1 | 1) {
    const at = order.steps.findIndex((n) => n.id === id);
    const other = order.steps[at + dir];
    if (!other) return;
    apply((g) => swapStepContent(g, id, other.id));
    select(other.id);
  }

  function showProblem(ids: string[]) {
    const id = ids[0];
    if (!id) return;
    select(id);
    if (phone) {
      window.setTimeout(() => document.getElementById(`step-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
    } else {
      request("focus", id);
    }
  }

  function closeInspector() {
    const id = selectedId;
    select(null);
    if (id) window.setTimeout(() => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${id}"]`)?.focus(), 0);
  }

  // --- undo, redo and leaving ------------------------------------------------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || isTyping(e.target) || !(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        draft.undo();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        e.preventDefault();
        draft.redo();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draft]);

  useEffect(() => {
    if (!session.dirty) return;
    function onUnload(e: BeforeUnloadEvent) {
      if (leavingRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [session.dirty]);

  function goBack() {
    leavingRef.current = true;
    router.push("/workflows");
  }

  async function deleteWorkflow() {
    if (!session.savedId) return;
    setDeleting("busy");
    setDeleteError(null);
    try {
      const res = await apiFetch(`/api/v1/workflows/${session.savedId}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        forget("workflow", session.savedId);
        goBack();
        return;
      }
      setDeleteError(res.status === 403 ? "This workflow belongs to the demo and cannot be deleted." : "It could not be deleted. Please try again.");
    } catch {
      setDeleteError("Could not reach the server. Please try again.");
    }
    setDeleting(null);
  }

  const moreItems = ((): OverflowItem[] => {
    const items: OverflowItem[] = [
      {
        label: session.description || showDescription ? "Edit the description" : "Add a description",
        icon: "pencil",
        onSelect: () => {
          setShowDescription(true);
          window.setTimeout(() => document.getElementById("wf-description")?.focus(), 30);
        },
      },
      { label: "Make a copy", icon: "copy", hint: "Saves what you see as a new workflow", onSelect: () => void session.saveAsCopy() },
    ];
    if (!session.isNew) {
      items.push({ label: "Delete this workflow", icon: "trash", tone: "danger", onSelect: () => setDeleting("ask") });
    }
    return items;
  })();

  // --- states other than "ready" ----------------------------------------------
  if (session.status === "loading") {
    return (
      <Room id="workflows" className="max-w-[1480px]! pt-4! sm:pt-5! lg:pt-5!">
        <div aria-busy="true" aria-label="Loading the workflow" className="space-y-4">
          <Skeleton height={60} className="rounded-2xl" />
          <Skeleton height={520} className="rounded-3xl" />
        </div>
      </Room>
    );
  }
  if (session.status === "not-found" || session.status === "error") {
    const missing = session.status === "not-found";
    return (
      <Room id="workflows">
        <EmptyRoom
          picture="workflows"
          title={missing ? "This workflow is not here" : "The workflow did not load"}
          body={missing ? "It may have been deleted, or it belongs to someone else." : (session.loadError ?? OFFLINE_MESSAGE)}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              {missing ? null : (
                <Button variant="secondary" icon="refresh" onClick={() => window.location.reload()}>
                  Try again
                </Button>
              )}
              <LinkButton href="/workflows" variant={missing ? "primary" : "secondary"}>
                Back to workflows
              </LinkButton>
            </div>
          }
        />
      </Room>
    );
  }

  const status = saveStatusKind({
    saving: session.saveState === "saving",
    error: session.saveState === "error",
    isNew: session.isNew,
    dirty: session.dirty,
  });
  const currentAgent = (slug: string) => session.agents.find((a) => a.slug === slug)?.description;
  const pickerTitle = picker?.mode === "change" ? "Change the agent" : "Add a step";
  const pickerHint =
    picker?.mode === "change"
      ? "The step keeps its instruction and its links."
      : picker?.mode === "add" && picker.afterId
        ? "It joins the step you selected."
        : "Pick the agent that does the work.";
  const pickerBody = picker ? (
    <AgentPicker
      agents={session.agents}
      loaded={session.agentsLoaded}
      title={pickerTitle}
      hint={pickerHint}
      currentSlug={picker.mode === "change" ? nodeById(graph, picker.stepId)?.agent_slug : undefined}
      afterSlug={picker.mode === "add" && picker.afterId ? nodeById(graph, picker.afterId)?.agent_slug : undefined}
      showHeader={!phone}
      onPick={pickAgent}
      onClose={() => closePicker(true)}
    />
  ) : null;

  const form = (stepId: string) => {
    const step = nodeById(graph, stepId);
    if (!step) return null;
    return (
      <StepForm
        step={step}
        graph={graph}
        order={order}
        nameOf={nameOf}
        description={currentAgent(step.agent_slug)}
        onPatch={(p, key) => patch(step.id, p, key)}
        onSetInput={(source, on) => toggleInput(step.id, source, on)}
        onChangeAgent={() => {
          opener.current = document.activeElement as HTMLElement | null;
          setPicker({ mode: "change", stepId: step.id });
        }}
        onRemove={() => remove([step.id])}
      />
    );
  };

  return (
    <Room id="workflows" className="max-w-[1480px]! pt-4! sm:pt-5! lg:pt-5! pb-4!">
      <h1 className="sr-only">{session.isNew ? "Build a workflow" : `Edit the workflow ${session.name}`}</h1>
      <div ref={fitRef} className="flex flex-col" style={fitStyle}>
      <BuilderToolbar
        name={session.name}
        onName={session.setName}
        status={status}
        showHistory={!phone}
        onBack={(e) => {
          if (session.dirty) {
            e.preventDefault();
            setLeaving(true);
          }
        }}
        undo={{ enabled: draft.canUndo, onClick: draft.undo }}
        redo={{ enabled: draft.canRedo, onClick: draft.redo }}
        tidy={{ enabled: graph.nodes.length > 1 && !order.hasLoop, onClick: tidyUp }}
        check={{ busy: session.checking, onClick: () => void session.runCheck() }}
        save={{ enabled: session.isNew || session.dirty, busy: session.saveState === "saving", onClick: () => void session.save() }}
        run={{ busy: session.running, onClick: () => (graph.nodes.length === 0 ? void session.run() : setAskRun(true)) }}
        more={moreItems}
      />

      {showDescription || session.description ? (
        <div className="mt-3">
          <label htmlFor="wf-description" className="sr-only">
            Workflow description
          </label>
          <input
            id="wf-description"
            value={session.description}
            onChange={(e) => session.setDescription(e.target.value)}
            maxLength={1000}
            placeholder="What is this workflow for? (optional)"
            aria-label="Workflow description"
            className="kit-t kit-focus-inset h-11 w-full rounded-xl border border-hairline bg-white/[0.03] px-4 text-base outline-none placeholder:text-zinc-500 sm:text-sm"
          />
        </div>
      ) : null}

      <div aria-live="polite">
        {session.saveError ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-hue-red/30 bg-hue-red/[0.07] px-4 py-3 text-sm text-foreground">
            <span className="min-w-0 flex-1 basis-64">{session.saveError}</span>
            {session.saveProblem === "readonly" ? (
              <Button size="sm" variant="secondary" onClick={() => void session.saveAsCopy("")}>
                Save as my own copy
              </Button>
            ) : session.saveProblem === "gone" ? (
              <Button size="sm" variant="secondary" onClick={() => void session.saveAsNew()}>
                Save it again as new
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => void session.save()}>
                Try again
              </Button>
            )}
          </div>
        ) : null}
        {session.runError ? (
          <p role="alert" className="mt-3 flex items-start gap-2.5 rounded-xl border border-hue-amber/35 bg-hue-amber/[0.07] px-4 py-3 text-sm text-foreground">
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-hue-amber" />
            {session.runError}
          </p>
        ) : null}
        {deleteError ? (
          <p role="alert" className="mt-3 rounded-xl border border-hue-red/30 bg-hue-red/[0.07] px-4 py-3 text-sm text-foreground">
            {deleteError}
          </p>
        ) : null}
      </div>

      <CheckPanel result={session.check} error={session.checkError} onShow={showProblem} onClose={() => { session.clearCheck(); }} />

      {phone ? (
        <PhoneEditor
          graph={graph}
          order={order}
          nameOf={nameOf}
          descriptionOf={currentAgent}
          openId={selectedId}
          onOpen={select}
          onPatch={patch}
          onSetInput={toggleInput}
          onChangeAgent={(id) => {
            opener.current = document.activeElement as HTMLElement | null;
            setPicker({ mode: "change", stepId: id });
          }}
          onRemove={(id) => remove([id])}
          onMove={moveOnPhone}
          onAdd={() => openAdd(selectedId ?? order.steps[order.steps.length - 1]?.id ?? null)}
          onStarter={applyStarter}
        />
      ) : (
        <div ref={canvasBox} className={`${styles.canvas} mt-4 min-h-[420px] flex-1`} style={{ height: "auto" }} data-testid="builder-canvas">
          <BuilderCanvas
            graph={graph}
            order={order}
            nameOf={nameOf}
            selectedId={selectedId}
            problems={problems}
            coverRight={selected ? PANEL_WIDTH : 0}
            apiRef={canvasApi}
            onSelect={select}
            onMove={(positions) => apply((g) => moveSteps(g, positions))}
            onConnect={(source, target) => apply((g) => connect(g, source, target))}
            onDelete={(stepIds, linkIds) => apply((g) => disconnect(removeSteps(g, stepIds), linkIds))}
            onAddAfter={(id) => {
              select(id);
              openAdd(id);
            }}
            onDropIntoSpace={(afterId, flow, page) => {
              const box = canvasBox.current;
              const w = box?.clientWidth ?? 900;
              const h = box?.clientHeight ?? 600;
              select(afterId);
              openAdd(afterId, {
                at: flow,
                left: Math.min(Math.max(14, page.x - 24), Math.max(14, w - 494)),
                top: Math.min(Math.max(62, page.y - 40), Math.max(62, h - 380)),
              });
            }}
          >
            {graph.nodes.length === 0 && !picker ? <EmptyStarters onPick={applyStarter} /> : null}
          </BuilderCanvas>

          <Button
            variant="secondary"
            icon="plus"
            data-tour="wf-add"
            data-picker-opener
            disabled={atLimit}
            title={atLimit ? `A workflow can have ${MAX_NODES} steps at most.` : undefined}
            onClick={() => (picker ? closePicker(true) : openAdd(selectedId))}
            aria-expanded={picker?.mode === "add"}
            className="absolute left-3.5 top-3.5 z-20 bg-[#17171e] shadow-[0_12px_30px_-12px_rgb(0_0_0/0.8)]"
          >
            Add a step
          </Button>

          {!selected && graph.nodes.length > 0 ? (
            <p className="pointer-events-none absolute bottom-4 right-4 z-10 hidden max-w-[28ch] text-right text-[12px] leading-snug text-muted lg:block">
              Drag the background to move around. Hold Ctrl or Cmd and scroll to zoom.
            </p>
          ) : null}

          {picker ? (
            <div
              ref={pickerBox}
              role="dialog"
              aria-label={pickerTitle}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  closePicker(true);
                }
              }}
              className={`${styles.float} ${styles.picker}`}
              style={picker.mode === "add" && picker.left !== undefined ? ({ left: picker.left, top: picker.top } as CSSProperties) : undefined}
            >
              {pickerBody}
            </div>
          ) : null}

          {selected ? (
            <Inspector number={order.numberById[selected.id]} name={selected.title.trim() || nameOf(selected.agent_slug)} onClose={closeInspector}>
              {form(selected.id)}
            </Inspector>
          ) : null}
        </div>
      )}

      {phone ? (
        <p aria-live="polite" className="mt-4 text-[14px] leading-snug text-muted">
          {sentence}
        </p>
      ) : (
        <OrderStrip
          sentence={sentence}
          loop={order.hasLoop}
          order={order}
          nameOf={nameOf}
          selectedId={selectedId}
          onSelect={(id) => {
            select(id);
            request("focus", id);
          }}
          tour={<TourButton id="workflow-builder" steps={BUILDER_TOUR} />}
        />
      )}

      {phone ? (
        <Drawer
          open={picker !== null}
          onClose={() => closePicker(true)}
          title={pickerTitle}
          description={pickerHint}
        >
          {pickerBody}
        </Drawer>
      ) : null}
      </div>

      <ConfirmDialog
        open={askRun}
        title={`Run "${session.name.trim() || "this workflow"}" now?`}
        choices={[
          ...(blanks.length > 0
            ? [
                {
                  label: "Fill it in",
                  variant: "primary" as const,
                  onClick: () => {
                    setAskRun(false);
                    select(blanks[0].stepId);
                  },
                },
              ]
            : []),
          {
            label: blanks.length > 0 ? "Run it anyway" : "Run it",
            variant: blanks.length > 0 ? ("secondary" as const) : ("primary" as const),
            onClick: () => {
              setAskRun(false);
              void session.run();
            },
          },
          { label: "Not now", variant: "ghost", onClick: () => setAskRun(false) },
        ]}
        onCancel={() => setAskRun(false)}
      >
        {blanks.length > 0 ? (
          <span className="mb-3 block text-foreground">
            Still to fill in: {blanks.map((b) => b.text).join(", ")}. Left like this, the agents have to guess.
          </span>
        ) : null}
        This starts a mission and uses part of the shared daily AI allowance. You can watch it on the mission board.
      </ConfirmDialog>

      <ConfirmDialog
        open={leaving}
        title="Leave without saving?"
        choices={[
          {
            label: "Save and leave",
            variant: "primary",
            onClick: async () => {
              if (await session.save()) goBack();
              else setLeaving(false);
            },
          },
          {
            label: "Leave without saving",
            variant: "danger",
            onClick: goBack,
          },
          { label: "Stay here", onClick: () => setLeaving(false) },
        ]}
        onCancel={() => setLeaving(false)}
      >
        You changed this workflow since the last save. Leave now and those changes are gone.
      </ConfirmDialog>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete this workflow?"
        choices={[
          { label: "Yes, delete it", variant: "danger", busy: deleting === "busy", onClick: () => void deleteWorkflow() },
          { label: "Keep it", onClick: () => setDeleting(null) },
        ]}
        onCancel={() => setDeleting(null)}
      >
        It is removed for good. Missions that already ran from it stay as they are.
      </ConfirmDialog>
    </Room>
  );
}
