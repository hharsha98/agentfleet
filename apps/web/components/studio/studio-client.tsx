"use client";

// One agent's room. A workbench with two panes that belong together: on the
// left "Your brief" (how you tell the agent what you want), on the right the
// live stage (the agent and its real tools at work) and below it the result.
// Idle = a friendly start. Running = the stage lights up from the real stream.
// Done = the stage folds to one line and the answer takes the space. Errors
// say what happened and offer a next step.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { lensFor } from "@/components/lenses/registry";
import { useToast } from "@/components/kit";
import { Room } from "@/components/room";
import type { OverflowItem, TourStep } from "@/components/room";
import { AnswerActions } from "@/components/results/answer-actions";
import { useResultData } from "@/components/results/answer-view";
import { buildHandoffPrompt } from "@/components/results/format";
import { followUpsFor, getFormSpec, getStudioConfig } from "@/lib/studio-presets";
import { skillsFor, softLineFor } from "@/lib/studio-copy";
import { encodeText } from "@/lib/text-cut";

import { BriefPane, type BriefTab } from "./brief-pane";
import { groupHistory, shortTitle } from "./history-model";
import { HistoryDrawer } from "./history-drawer";
import { LiveStage } from "./live-stage";
import { ErrorPanel, NextSteps, TurnCard, TurnResult } from "./result-view";
import { describeTools, excerptOf } from "./stage-model";
import { StudioTop } from "./studio-top";
import { useHistory } from "./use-history";
import { parseRecording, useStudioRun, type Recording } from "./use-studio-run";

export type StudioAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
  model: string;
  tools: string[];
};

function humanize(slug: string): string {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const subscribeNarrow = (cb: () => void) => {
  const mq = window.matchMedia("(max-width: 639px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function StudioClient({
  agent,
  agents,
  initialPrompt,
  openRun,
}: {
  agent: StudioAgent;
  agents: { slug: string; name: string }[];
  initialPrompt?: string;
  /** From ?open=<id>: a saved run to show right away. */
  openRun?: string;
}) {
  const config = getStudioConfig(agent.slug);
  const spec = getFormSpec(agent.slug);
  const lens = lensFor(agent.slug);
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const tools = useMemo(() => describeTools(agent.tools), [agent.tools]);
  const skills = skillsFor(agent.slug);
  const narrow = useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia("(max-width: 639px)").matches,
    () => false,
  );

  const {
    run,
    before,
    after,
    elapsedMs,
    recording,
    setRecording,
    canFollowUp,
    send,
    retry,
    stop,
    replay,
    loadHistory,
    promptOf,
    reset,
  } = useStudioRun(agent.id, agent.slug);

  // An agent with a desk of its own opens on it: that is what makes it this agent.
  const firstTab: BriefTab = lens.Bench ? "bench" : "quick";
  const [tab, setTab] = useState<BriefTab>(initialPrompt ? "own" : firstTab);
  const [draft, setDraft] = useState(initialPrompt ?? "");
  const [readyNote, setReadyNote] = useState(Boolean(initialPrompt));
  const [replaySpeed, setReplaySpeed] = useState<1 | 3>(1);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);

  const idle = run.status === "idle";
  const running = run.status === "running";
  const settled = run.status === "done" || run.status === "stopped";
  const data = useResultData(run.steps, run.answer, running);

  const history = useHistory(agent.id, settled && run.mode === "live" ? `${run.prompt}:${run.finishedMs}` : "idle");
  const pastGroups = useMemo(() => groupHistory(history.items ?? []), [history.items]);

  // The address carried the request: use it once, then keep the address clean.
  useEffect(() => {
    if (initialPrompt || openRun) window.history.replaceState(null, "", window.location.pathname);
  }, [initialPrompt, openRun]);

  // Home's "Pick up where you left off" opens a saved run.
  const { toast } = useToast();
  useEffect(() => {
    if (!openRun) return;
    let left = false;
    void loadHistory(openRun).then((shown) => {
      if (left) return;
      if (shown) setHistoryId(openRun);
      else if (shown === false) toast({ title: "That run could not be opened", description: "It may have been removed.", tone: "error" });
    });
    return () => {
      left = true;
    };
  }, [openRun, loadHistory, toast]);

  // Is there a recorded run for this agent? The index lists the agents that
  // have one, so an agent without a recording makes no failing request.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const index = await fetch("/recorded/studio/index.json", { cache: "no-store" });
        if (!index.ok) return;
        const slugs: unknown = await index.json();
        if (!Array.isArray(slugs) || !slugs.includes(agent.slug)) return;
        const res = await fetch(`/recorded/studio/${agent.slug}.json`, { cache: "no-store" });
        if (!res.ok) return;
        const rec = parseRecording(await res.json());
        if (rec && !cancelled) setRecording(rec);
      } catch {
        // no recording: the option simply stays hidden
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agent.slug, setRecording]);

  // Bring the stage into view when a run starts: on a phone it is below the
  // brief, and after a long bench it can be above the screen.
  useEffect(() => {
    const el = stageRef.current;
    if (run.status !== "running" || !el) return;
    const top = el.getBoundingClientRect().top;
    if (window.innerWidth >= 1024 && top >= 60 && top < window.innerHeight * 0.6) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }, [run.status, run.prompt]);

  function start(prompt: string) {
    setHistoryId(null);
    setDraft("");
    setReadyNote(false);
    void send(prompt);
  }

  function startFollowUp(text: string) {
    const t = text.trim();
    if (!t) return;
    setHistoryId(null);
    void send(t, { followUp: true });
  }

  const ask = (text: string) => {
    if (running) return;
    if (canFollowUp) startFollowUp(text);
    else start(text);
  };

  function watch(rec: Recording) {
    setHistoryId(null);
    replay(rec, replaySpeed);
  }

  function changeAndRerun() {
    setDraft(run.prompt);
    setTab("own");
    setReadyNote(false);
    setHistoryId(null);
    reset();
  }

  function startOver() {
    setTab(firstTab);
    setHistoryId(null);
    reset();
  }

  const handoffs = config.handoffs.filter((h) => agents.some((a) => a.slug === h.slug)).slice(0, 2);
  const nameOf = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? humanize(slug);
  const handoffHref = (h: { slug: string; prompt: string }) =>
    `/agents/${h.slug}?prompt=${encodeText(buildHandoffPrompt(h.prompt, run.answer))}`;

  const more: OverflowItem[] = [
    { label: "Open in Chat", icon: "chat", href: `/chat?agent=${encodeURIComponent(agent.slug)}` },
    { label: "Give it an exam", icon: "list-checks", href: `/evals?agent=${encodeURIComponent(agent.slug)}` },
    {
      label: "Do this on a schedule",
      icon: "clock",
      href: `/automations?agent=${encodeURIComponent(agent.slug)}${run.prompt ? `&prompt=${encodeText(run.prompt, 600)}` : ""}`,
    },
    { label: "Make a copy to edit", icon: "copy", href: `/agents?new=1&from=${encodeURIComponent(agent.slug)}` },
  ];

  const tour: TourStep[] = [
    {
      target: "brief",
      title: "Your brief",
      body: lens.Bench
        ? "Tell the agent what you want: use the desk made for this agent, pick a one-click starter, or write it in your own words."
        : "Tell the agent what you want: pick a one-click starter, choose a few options, or write it in your own words.",
    },
    {
      target: "blueprint",
      title: "Your blueprint",
      body: "Every block you pick shows up here with its links. Send a request through it, or tap a block and see what happens when it breaks.",
    },
    {
      target: "stage",
      title: "The live stage",
      body: "The agent sits in the middle with the tools it can use. Each tool lights up when the agent really uses it.",
    },
    {
      target: "past",
      title: "Past runs",
      body: "Everything you asked this agent before. Read an old answer again, or run the same question once more.",
    },
    {
      target: "more",
      title: "More things to do",
      body: "Open this agent in Chat, give it an exam, set it on a schedule, or make a copy you can edit.",
    },
  ];

  const onBench = idle && tab === "bench" && Boolean(lens.Bench);
  // This bench draws its own large picture and starts the run beside it.
  const ownStage = onBench && Boolean(lens.benchOwnStage);
  const excerpt = excerptOf(recording);
  const hasAnswer = run.answer.trim().length > 0;
  const showResult = hasAnswer || data.plainSources.length > 0 || data.videos.length > 0;

  return (
    <Room id="agents" hue={hue}>
      <div className="-mt-3 space-y-10 lg:-mt-8">
        <StudioTop
          agent={agent}
          soft={softLineFor(agent.slug, agent.description)}
          pastCount={history.status === "ready" ? pastGroups.length : null}
          onPast={() => setHistoryOpen(true)}
          more={more}
          tour={tour}
        />

        <div
          className={
            ownStage
              ? "grid"
              : onBench
                ? "grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12"
                : "grid gap-8 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:gap-12"
          }
        >
          {/* Left: the brief */}
          <div className={`min-w-0 ${onBench ? "" : "lg:sticky lg:top-20"} lg:self-start`}>
            <BriefPane
              agent={agent}
              config={config}
              spec={spec}
              lens={lens}
              tab={tab}
              onTab={setTab}
              draft={draft}
              onDraft={(v) => {
                setDraft(v);
                setReadyNote(false);
              }}
              readyNote={readyNote}
              run={run}
              elapsedMs={elapsedMs}
              tools={agent.tools}
              onStart={start}
              onStop={stop}
              onChange={changeAndRerun}
              onNew={startOver}
              onRunAgain={() => start(run.prompt)}
            />
          </div>

          {/* Right: the stage and the result */}
          {ownStage ? null : (
            <div
              ref={stageRef}
              className={`min-w-0 scroll-mt-20 space-y-10 ${onBench ? "lg:sticky lg:top-20 lg:self-start" : ""}`}
            >
              {before.length > 0 ? (
                <div className="space-y-3">
                  {before.map((turn, i) => (
                    <TurnCard key={`${i}-${turn.prompt}`} run={turn} position={i} lens={lens} busy={running} onAsk={ask} />
                  ))}
                </div>
              ) : null}

              <LiveStage
                agent={agent}
                tools={tools}
                skills={skills}
                run={run}
                link={data.link}
                recording={recording}
                replaySpeed={replaySpeed}
                onReplaySpeed={setReplaySpeed}
                onWatch={() => recording && watch(recording)}
                excerpt={excerpt}
                compact={narrow}
                afterStage={
                  run.status === "error" ? (
                    <ErrorPanel
                      message={run.error}
                      onRetry={retry}
                      onWatch={recording ? () => watch(recording) : null}
                      onBack={startOver}
                    />
                  ) : null
                }
              />

              {run.status === "stopped" ? (
                <p
                  className="rounded-xl border border-hue-amber/30 bg-hue-amber/10 px-4 py-3 text-[15px] text-foreground"
                  role="status"
                >
                  You stopped this run. Nothing more will be added.
                  {hasAnswer ? " The answer so far is below." : ""}
                </p>
              ) : null}

              {showResult ? (
                <section aria-labelledby="studio-answer" data-tour="result">
                  <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                    <h2 id="studio-answer" className="text-xl font-medium tracking-tight text-foreground">
                      The answer
                    </h2>
                    {settled && run.modelLabel ? <p className="text-[13px] text-muted">Written by {run.modelLabel}</p> : null}
                  </div>
                  <TurnResult run={run} data={data} lens={lens} busy={running} onAsk={ask} />
                  {settled && hasAnswer ? (
                    <div className="mt-8 border-t border-hairline pt-5">
                      <AnswerActions
                        agentName={agent.name}
                        agentSlug={agent.slug}
                        prompt={run.prompt}
                        answer={run.answer}
                        sources={data.sources}
                        modelLabel={run.modelLabel}
                        title={shortTitle(run.prompt, 60)}
                        ownCopy={lens.coversAnswer?.(run) === "whole"}
                      />
                    </div>
                  ) : null}
                </section>
              ) : null}

              {after.length > 0 ? (
                <div className="space-y-3">
                  {after.map((turn, i) => (
                    <TurnCard key={`${i}-${turn.prompt}`} run={turn} position={before.length + 1 + i} lens={lens} busy={running} onAsk={ask} />
                  ))}
                </div>
              ) : null}

              {settled && hasAnswer ? (
                <NextSteps
                  run={run}
                  canFollowUp={canFollowUp}
                  followUps={followUpsFor(agent.slug)}
                  handoffs={handoffs}
                  nameOf={nameOf}
                  handoffHref={handoffHref}
                  onFollowUp={startFollowUp}
                  note={
                    run.mode === "replay" ? (
                      <p className="max-w-[60ch] text-[15px] text-muted">
                        That was a recording. Try it live: pick a starter or write your own request on the left.
                      </p>
                    ) : run.mode === "history" ? (
                      <p className="max-w-[60ch] text-[15px] text-muted">
                        This is a saved run, so it is read-only. Run it again to ask follow-up questions.
                      </p>
                    ) : null
                  }
                />
              ) : null}
            </div>
          )}
        </div>
      </div>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        agentName={agent.name}
        items={history.items}
        status={history.status}
        onRetryLoad={history.reload}
        activeId={historyId}
        busy={running}
        onOpenRun={async (id) => {
          const ok = await loadHistory(id);
          if (ok) {
            setHistoryId(id);
            setTab(firstTab);
          }
          // Something newer took over the screen: nothing to complain about.
          return ok !== false;
        }}
        onRunAgain={async (id) => {
          const prompt = await promptOf(id);
          if (!prompt) return false;
          start(prompt);
          return true;
        }}
      />
    </Room>
  );
}
