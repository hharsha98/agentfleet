"use client";

// "Build your own": a two-pane workshop. On the left, four short steps with one
// question each; on the right, the agent you are building, live. A draft
// survives closing by accident. The last step tries the draft before anything
// is saved; "Save and try it" makes the agent and asks it for real, right here.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { createAgent, failureText, listModels, updateAgent } from "@/components/builder/agents-api";
import { slugify, type Agent } from "@/components/builder/builder-logic";
import { Button, IconButton, LinkButton } from "@/components/kit";
import { trapTarget } from "@/components/kit/kit-logic";
import { paletteOpen } from "@/components/kit/palette-open";
import { Icon } from "@/components/landing/icons";

import { AgentOrb } from "./agent-orb";
import { useTestChat } from "./use-test-chat";
import { WorkshopPreview } from "./workshop-preview";
import {
  DEFAULT_QUESTION,
  DRAFT_KEY,
  STEPS,
  descriptionFor,
  draftErrors,
  draftFromAgent,
  draftFromIdea,
  emptyDraft,
  isDirty,
  parseDraft,
  readiness,
  serializeDraft,
  suggestName,
  uniqueName,
  withInstructions,
  type Draft,
  type Idea,
  type Personality,
  type StepId,
} from "./workshop-logic";
import { remember } from "@/lib/trail";

import { StepJob, StepPersonality, StepTest, StepTools, type Patch } from "./workshop-steps";

export type WorkshopStart = { fromSlug?: string; idea?: string };

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const noopSubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

function readStored(): Draft | null {
  try {
    const d = parseDraft(window.sessionStorage.getItem(DRAFT_KEY));
    return d && isDirty(d) ? d : null;
  } catch {
    return null;
  }
}

function initialDraft(start: WorkshopStart, agents: Agent[], toolNames: string[]): { draft: Draft; resumed: boolean } {
  const names = agents.map((a) => a.name);
  const from = start.fromSlug ? agents.find((a) => a.slug === start.fromSlug) : undefined;
  if (from) return { draft: draftFromAgent(from, names), resumed: false };
  if (start.idea) {
    const d = emptyDraft();
    const job = start.idea.trim().slice(0, 300);
    return {
      draft: withInstructions({ ...d, job, name: suggestName(job, 0, names) }),
      resumed: false,
    };
  }
  const stored = readStored();
  if (stored) {
    // The list of tools may still be on its way: keep the picked ones until it is here.
    const tools = toolNames.length === 0 ? stored.tools : stored.tools.filter((t) => toolNames.includes(t));
    return { draft: { ...stored, tools }, resumed: true };
  }
  return { draft: emptyDraft(), resumed: false };
}

export function Workshop({
  start,
  agents,
  toolNames,
  onClose,
  onCreated,
}: {
  start: WorkshopStart;
  agents: Agent[];
  toolNames: string[];
  onClose: () => void;
  onCreated: (agent: Agent | null) => void;
}) {
  const isClient = useIsClient();
  const [init] = useState(() => (typeof window === "undefined" ? { draft: emptyDraft(), resumed: false } : initialDraft(start, agents, toolNames)));
  const [draft, setDraft] = useState<Draft>(init.draft);
  const [resumed, setResumed] = useState(init.resumed);
  const [step, setStep] = useState(0);
  const [attempted, setAttempted] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [saved, setSaved] = useState<Agent | null>(null);
  const [savedKey, setSavedKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ text: string; fix?: { label: string; run: () => void } } | null>(null);
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [justAttached, setJustAttached] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const panelRef = useRef<HTMLDivElement>(null);
  const chat = useTestChat(saved?.id ?? null);

  const takenSlugs = useMemo(() => agents.filter((a) => a.id !== saved?.id).map((a) => a.slug), [agents, saved]);
  const takenNames = useMemo(() => agents.map((a) => a.name), [agents]);
  const errors = draftErrors(draft, takenSlugs);
  // After saving, the address is fixed, so a changed name cannot clash with it.
  const effErrors = saved ? { ...errors, name: draft.name.trim() ? null : errors.name } : errors;
  const ready = readiness(
    saved ? { ...draft, name: draft.name || "x" } : draft,
    saved ? [] : takenSlugs,
    chat.state.status === "done",
    saved !== null,
  );
  const slug = saved?.slug ?? slugify(draft.name);

  const payload = useMemo(
    () => ({
      name: draft.name.trim(),
      description: descriptionFor(draft),
      system_prompt: draft.prompt.trim(),
      model: draft.model,
      temperature: draft.temperature,
      tools: draft.tools.filter((t) => toolNames.includes(t)),
      mcp_servers: draft.mcp.filter((s) => s.name.trim() || s.url.trim()),
    }),
    [draft, toolNames],
  );
  const dirtySinceSave = saved !== null && JSON.stringify(payload) !== savedKey;

  useEffect(() => {
    let cancelled = false;
    listModels().then((l) => {
      if (!cancelled) setModels(l);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep the draft so an accidental close or reload does not lose it.
  useEffect(() => {
    try {
      if (!saved && isDirty(draft)) window.sessionStorage.setItem(DRAFT_KEY, serializeDraft(draft));
    } catch {
      // Storage blocked: the draft then only lives while the workshop is open.
    }
  }, [draft, saved]);

  const patch: Patch = useCallback((change) => {
    setDraft((d) => withInstructions({ ...d, ...(typeof change === "function" ? change(d) : change) }));
  }, []);

  function setPersonality(change: Partial<Personality>) {
    patch((d) => ({ personality: { ...d.personality, ...change } }));
  }

  function goStep(i: number) {
    const next = Math.max(0, Math.min(STEPS.length - 1, i));
    setStep(next);
    setConfirmClose(false);
    const id: StepId = STEPS[next].id;
    setDraft((d) => (d.visited.includes(id) ? d : { ...d, visited: [...d.visited, id] }));
    // Every step starts at its question: on a wide screen the step scrolls by itself, on a phone the whole sheet does.
    requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>("[data-step-body]")?.scrollTo({ top: 0 });
      panelRef.current?.querySelector<HTMLElement>("[data-steps]")?.scrollIntoView({ block: "start" });
    });
  }

  function chooseIdea(idea: Idea) {
    const fresh = draftFromIdea(idea, toolNames, takenNames);
    setDraft((d) => ({ ...fresh, visited: d.visited, nameSeed: d.nameSeed }));
    setQuestion(idea.question ?? DEFAULT_QUESTION);
    setResumed(false);
  }

  function anotherName() {
    setDraft((d) => withInstructions({ ...d, nameSeed: d.nameSeed + 1, name: suggestName(d.job, d.nameSeed + 1, takenNames) }));
  }

  function changeTools(next: string[]) {
    const added = next.find((t) => !draft.tools.includes(t));
    patch({ tools: next });
    if (added) {
      setJustAttached(added);
      window.setTimeout(() => setJustAttached((j) => (j === added ? null : j)), 1700);
    }
  }

  async function save() {
    if (saving) return;
    if (!ready.canSave) {
      setAttempted(true);
      goStep(0);
      return;
    }
    setSaving(true);
    setSaveError(null);
    const r = saved ? await updateAgent(saved.id, payload) : await createAgent({ ...payload, slug: slugify(draft.name) });
    setSaving(false);
    if (!r.ok) {
      if (r.status === 409) {
        setSaveError({
          text: `The short address "${slugify(draft.name)}" is already used by another agent.`,
          fix: {
            label: `Call it ${uniqueName(draft.name, [...takenNames, draft.name])}`,
            run: () => {
              patch({ name: uniqueName(draft.name, [...takenNames, draft.name]) });
              setSaveError(null);
            },
          },
        });
      } else if (r.status === 403) {
        setSaveError({ text: "This agent cannot be changed." });
      } else {
        setSaveError({ text: failureText(r, "We could not save the agent. Please try again.") });
      }
      return;
    }
    const agent = r.data;
    if (!agent) {
      setSaveError({ text: "The server sent back something we could not read. Please try again." });
      return;
    }
    setSaved(agent);
    setSavedKey(JSON.stringify(payload));
    try {
      window.sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // nothing to clean up
    }
    remember({ kind: "agent", id: agent.slug, title: agent.name, href: `/agents/${agent.slug}` });
    onCreated(agent);
    if (!question.trim()) setQuestion(DEFAULT_QUESTION);
    void chat.ask(question.trim() || DEFAULT_QUESTION, agent.id);
  }

  function startFresh() {
    try {
      window.sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // nothing to clean up
    }
    setDraft(emptyDraft());
    setQuestion(DEFAULT_QUESTION);
    setStep(0);
    setResumed(false);
  }

  function requestClose() {
    if (saved || !isDirty(draft)) {
      onClose();
      return;
    }
    // Escape while the question is open means "keep working".
    if (confirmClose) keepWorking();
    else setConfirmClose(true);
  }
  function keepWorking() {
    setConfirmClose(false);
    panelRef.current?.querySelector<HTMLElement>("[data-close]")?.focus();
  }
  function throwAway() {
    try {
      window.sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // nothing to clean up
    }
    onClose();
  }

  const closeRef = useRef(requestClose);
  useEffect(() => {
    closeRef.current = requestClose;
  });

  // Modal behaviour: focus trap, Escape, no page scroll behind, focus back to the opener.
  useEffect(() => {
    if (!isClient) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const prev = document.body.style.overflow;
    Object.assign(document.body.style, { overflow: "hidden" });
    const list = () => (panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null) : []);
    (list()[1] ?? list()[0] ?? panel)?.focus();
    function onKey(e: KeyboardEvent) {
      if (paletteOpen()) return;
      if (e.key === "Escape") {
        // An open menu or popup inside handles Escape itself.
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = list();
      if (items.length === 0) {
        e.preventDefault();
        panel?.focus();
        return;
      }
      const at = items.indexOf(document.activeElement as HTMLElement);
      const target = trapTarget(items.length, at, e.shiftKey);
      if (target !== null) {
        e.preventDefault();
        items[target].focus();
      } else if (at === -1) {
        e.preventDefault();
        items[0].focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      Object.assign(document.body.style, { overflow: prev });
      opener?.focus?.();
    };
  }, [isClient]);

  if (!isClient) return null;

  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const title = saved ? "Your agent" : start.fromSlug ? "Make your copy" : "Build your own agent";

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div aria-hidden className="kit-fade-in absolute inset-0 bg-black/70" onClick={requestClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="workshop-title"
        tabIndex={-1}
        className="room-hue-amber kit-fade-in absolute inset-0 flex flex-col overflow-hidden bg-[#0f0f15] outline-none sm:inset-4 sm:rounded-3xl sm:border sm:border-white/12 lg:inset-x-0 lg:inset-y-7 lg:mx-auto lg:max-w-[1180px]"
        style={{
          backgroundImage:
            "radial-gradient(70% 50% at 80% 0%, color-mix(in oklab, var(--room) 14%, transparent), transparent 70%)",
        }}
      >
        <header className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <AgentOrb slug={slug || "new"} name={draft.name || "New"} size={34} />
            <h2 id="workshop-title" className="font-display truncate text-[26px] font-normal leading-none text-foreground">
              {title}
            </h2>
          </div>
          <IconButton icon="x" aria-label="Close the workshop" data-close onClick={requestClose} />
        </header>

        <div className="relative min-h-0 flex-1 overflow-y-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:overflow-hidden">
          {/* The agent being built. A bar on phones (open it to see the picture), always open on desktop. */}
          <aside
            aria-label="The agent you are building"
            className="order-first border-b border-white/10 px-5 py-4 sm:px-7 lg:order-none lg:col-start-2 lg:row-start-1 lg:overflow-y-auto lg:border-b-0 lg:border-l lg:py-6"
          >
            <button
              type="button"
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen((o) => !o)}
              className="kit-focus flex min-h-11 w-full items-center gap-3 rounded-lg text-left lg:hidden"
            >
              <AgentOrb slug={slug || "new"} name={draft.name || "New"} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{draft.name.trim() || "Your new agent"}</span>
                <span className="block truncate text-[13px] text-muted">{ready.line}</span>
              </span>
              <Icon name="chevron-down" className={`kit-t h-4 w-4 text-muted ${previewOpen ? "rotate-180" : ""}`} />
            </button>
            <div className={`${previewOpen ? "mt-4 block" : "hidden"} lg:mt-0 lg:block`}>
              <WorkshopPreview draft={draft} ready={ready} justAttached={justAttached} address={saved?.slug ?? null} />
            </div>
          </aside>

          <div className="lg:col-start-1 lg:row-start-1 lg:flex lg:min-h-0 lg:flex-col">
            <nav aria-label="Steps" data-steps className="px-5 pt-5 sm:px-7">
              <ol className="flex overflow-x-auto border-b border-white/10 sm:gap-1">
                {STEPS.map((s, i) => {
                  const active = i === step;
                  const done = ready.done[s.id];
                  return (
                    <li key={s.id} className="shrink-0">
                      <button
                        type="button"
                        aria-current={active ? "step" : undefined}
                        onClick={() => goStep(i)}
                        className={`kit-t kit-focus relative flex min-h-11 cursor-pointer items-center gap-1.5 rounded-t-lg px-1.5 py-2.5 text-sm sm:gap-2 sm:px-3 sm:text-[15px] ${
                          active ? "text-foreground" : "text-muted hover:text-foreground"
                        }`}
                      >
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-medium ${
                            done ? "bg-[var(--room)] text-[#0b0b10]" : active ? "border border-[var(--room)] room-ink" : "border border-white/20"
                          }`}
                        >
                          {done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                        </span>
                        {s.label}
                        {active ? (
                          <span aria-hidden className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-[var(--room)]" />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </nav>

            <div className="px-5 pb-6 pt-7 sm:px-7 lg:min-h-0 lg:flex-1 lg:overflow-y-auto" data-step-body>
              {resumed && !saved && step === 0 ? (
                <p className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-muted">
                  You are continuing the draft you left earlier.
                  <button
                    type="button"
                    className="kit-focus cursor-pointer rounded text-foreground underline underline-offset-4"
                    onClick={startFresh}
                  >
                    Start fresh
                  </button>
                </p>
              ) : null}
              {saved && step !== 3 ? (
                <p className="mb-5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-muted">
                  {saved.name} is saved. Your changes count once you save them in the last step.
                </p>
              ) : null}
              <h3 className="font-display text-[34px] font-normal leading-[1.05] text-foreground sm:text-[40px]">
                {current.question}
              </h3>
              <div className="mt-6">
                {current.id === "job" ? (
                  <StepJob
                    draft={draft}
                    errors={effErrors}
                    showErrors={attempted || draft.name.length > 0}
                    patch={patch}
                    onIdea={chooseIdea}
                    onAnotherName={anotherName}
                  />
                ) : null}
                {current.id === "personality" ? (
                  <StepPersonality
                    draft={draft}
                    patch={patch}
                    setPersonality={setPersonality}
                    onRewrite={() => setDraft((d) => withInstructions({ ...d, promptEdited: false }))}
                  />
                ) : null}
                {current.id === "tools" ? (
                  <StepTools draft={draft} toolNames={toolNames} models={models} patch={patch} onToolsChange={changeTools} />
                ) : null}
                {current.id === "test" ? (
                  <StepTest
                    draft={draft}
                    slug={slug}
                    saved={saved !== null}
                    saving={saving}
                    saveError={saveError}
                    state={chat.state}
                    question={question}
                    setQuestion={setQuestion}
                    onSave={() => void save()}
                    onAsk={() => void chat.ask(question)}
                    onTry={() => void chat.tryDraft(question, { prompt: draft.prompt.trim(), model: draft.model || models[0] || "" })}
                    canTry={ready.canSave && models.length > 0}
                    onStop={chat.stop}
                    onChange={() => goStep(0)}
                    onTakeSuggestion={() => setQuestion(DEFAULT_QUESTION)}
                    canSave={ready.canSave}
                    dirtySinceSave={dirtySinceSave}
                  />
                ) : null}
              </div>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5 sm:px-7">
              <Button variant="ghost" disabled={step === 0} onClick={() => goStep(step - 1)}>
                Back
              </Button>
              {last ? (
                saved ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={onClose}>
                      Done
                    </Button>
                    <LinkButton href={`/agents/${saved.slug}`} variant="primary" iconRight="arrow-right">
                      Open its page
                    </LinkButton>
                  </div>
                ) : null
              ) : (
                <Button iconRight="arrow-right" onClick={() => goStep(step + 1)}>
                  Next
                </Button>
              )}
            </footer>
          </div>
        </div>

        {confirmClose ? (
          <div
            role="alertdialog"
            aria-labelledby="keep-title"
            className="absolute inset-x-4 bottom-4 z-10 mx-auto max-w-md rounded-2xl border border-white/15 bg-[#17171f] p-5 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)] sm:bottom-8"
          >
            <p id="keep-title" className="text-base font-medium text-foreground">Keep your draft for later?</p>
            <p className="mt-1 text-sm text-muted">You have typed things in. We can hold them until you come back.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button autoFocus onClick={onClose}>
                Keep the draft
              </Button>
              <Button variant="secondary" onClick={throwAway}>
                Throw it away
              </Button>
              <Button variant="ghost" onClick={keepWorking}>
                Keep working
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
