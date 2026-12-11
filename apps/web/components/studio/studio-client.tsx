"use client";

// Agent Studio: the guided page for one agent. Idle = a friendly start (hero
// card, one-click tasks, a guided form, a free-text box). Running = a live
// step timeline built from real stream frames. Done = the answer, sources and
// clear next steps. Errors always say what happened and offer Retry.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Button, LinkButton, Segmented, StatusPill, TextArea, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { HUE_CLASSES, Icon } from "@/components/landing/icons";
import { AgentHero } from "@/components/results/agent-hero";
import { AnswerView, useResultData } from "@/components/results/answer-view";
import { buildHandoffPrompt } from "@/components/results/format";
import { NextChips } from "@/components/results/next-chips";
import { TurnActions } from "@/components/results/turn-actions";
import { HUE_CARD_BORDER } from "@/components/ui/glow";
import { shouldSubmitOnEnter } from "@/components/chat/logic";
import { followUpsFor, getFormSpec, getStudioConfig } from "@/lib/studio-presets";

import { HistoryPanel } from "./history-panel";
import { MakeItYours } from "./make-it-yours";
import { FinishCheck, RunStrip, StepTimeline } from "./timeline";
import { formatDuration } from "./tool-meta";
import { parseRecording, useStudioRun, type Recording } from "./use-studio-run";

export type StudioAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
  model: string;
  tools: string[];
};

const card = "af-card bg-surface-1 p-4 sm:p-5";

function humanize(slug: string): string {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatCaptured(iso: string | undefined): string {
  if (!iso) return "earlier";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "earlier";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "Captured 9 Dec, 22:12. The real run took 14.6 s." Always shown with a recording. */
function recordingFacts(rec: Recording): string {
  return `Captured ${formatCaptured(rec.captured_at)}${
    rec.real_duration_ms ? `. The real run took ${formatDuration(rec.real_duration_ms)}.` : "."
  }`;
}

export function StudioClient({
  agent,
  agents,
  initialPrompt,
}: {
  agent: StudioAgent;
  agents: { slug: string; name: string }[];
  initialPrompt?: string;
}) {
  const config = getStudioConfig(agent.slug);
  const spec = getFormSpec(agent.slug);
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const tone = HUE_CLASSES[hue];
  const {
    run,
    elapsedMs,
    speed,
    recording,
    setRecording,
    canFollowUp,
    send,
    retry,
    stop,
    replay,
    loadHistory,
    reset,
  } = useStudioRun(agent.id);

  const [draft, setDraft] = useState(initialPrompt ?? "");
  const [followUp, setFollowUp] = useState("");
  const [replaySpeed, setReplaySpeed] = useState<1 | 3>(1);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const runRef = useRef<HTMLDivElement>(null);

  const idle = run.status === "idle";
  const running = run.status === "running";
  const finished = run.status === "done";
  const data = useResultData(run.steps, run.answer, running);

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

  // Bring the run into view when it starts.
  useEffect(() => {
    if (run.status !== "running") return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    runRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [run.status, run.prompt]);

  function start(prompt: string) {
    setHistoryId(null);
    setDraft("");
    void send(prompt);
  }

  function startFollowUp(text: string) {
    const t = text.trim();
    if (!t) return;
    setFollowUp("");
    setHistoryId(null);
    void send(t, { followUp: true });
  }

  function handoffHref(slug: string, prompt: string): string {
    return `/agents/${slug}?prompt=${encodeURIComponent(buildHandoffPrompt(prompt, run.answer))}`;
  }

  const handoffs = config.handoffs.filter((h) => agents.some((a) => a.slug === h.slug));
  const nameOf = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? humanize(slug);

  const replayLabel =
    run.mode === "replay" && recording
      ? `Recorded run. Captured ${formatCaptured(recording.captured_at)}${
          recording.real_duration_ms ? `. The real run took ${formatDuration(recording.real_duration_ms)}` : ""
        }${speed === 3 ? ". Replayed at 3× speed" : ""}.`
      : null;

  const starterGrid = (compact: boolean) => (
    <ul className={cx("m-0 grid list-none gap-3 p-0", compact ? "" : "sm:grid-cols-2")}>
      {config.presets.map((p) => (
        <li key={p.title} className="min-w-0">
          <button
            type="button"
            disabled={running}
            onClick={() => start(p.prompt)}
            className="kit-t kit-focus kit-press kit-lift flex h-full min-h-14 w-full items-start gap-3 rounded-xl border border-hairline bg-surface-1 p-3.5 text-left hover:border-white/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", tone.tile)}>
              <Icon name="zap" className={cx("h-4 w-4", tone.icon)} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground">{p.title}</span>
              {!compact ? (
                <span className="mt-1 line-clamp-3 block text-xs leading-relaxed text-muted">{p.prompt}</span>
              ) : null}
            </span>
            <span className="mt-0.5 flex shrink-0 items-center gap-1 text-xs text-[var(--accent-soft)]" aria-hidden>
              Run
              <Icon name="arrow-right" className="h-3.5 w-3.5" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

  const freeText = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) start(draft);
      }}
      className="flex flex-col gap-2 sm:flex-row sm:items-end"
    >
      <label htmlFor="studio-free" className="sr-only">
        Ask {agent.name} anything
      </label>
      <div className="min-w-0 flex-1">
        <TextArea
          id="studio-free"
          autoGrow
          rows={2}
          maxHeight={200}
          maxLength={4000}
          value={draft}
          autoFocus={!!initialPrompt}
          placeholder={`Or ask ${agent.name} anything in your own words…`}
          className="!min-h-12"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (shouldSubmitOnEnter({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing })) {
              e.preventDefault();
              if (draft.trim() && !running) start(draft);
            }
          }}
        />
      </div>
      <Button type="submit" size="lg" icon="play" disabled={!draft.trim() || running} className="sm:self-stretch">
        Start
      </Button>
    </form>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/agents"
        className="kit-t kit-focus inline-flex min-h-10 items-center gap-1 rounded-lg px-1 text-sm text-muted hover:text-foreground"
      >
        <Icon name="arrow-right" className="h-4 w-4 rotate-180" /> All agents
      </Link>

      <div className="mt-2">
        <AgentHero
          agent={agent}
          heading="h1"
          action={
            <LinkButton href={`/chat?agent=${encodeURIComponent(agent.slug)}`} size="sm" iconRight="arrow-right">
              Open in Chat
            </LinkButton>
          }
          footer={
            <p>
              {finished && run.modelLabel
                ? `Answered by ${run.modelLabel}.`
                : "Runs on free AI models. If one is busy, the studio switches to another and tells you."}
            </p>
          }
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {idle && (
            <>
              {initialPrompt && (
                <p className="rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-sm" role="status">
                  Your prompt is ready below. Read it, change anything you like, then press Start.
                </p>
              )}

              <section className={card} aria-labelledby="studio-start">
                <h2 id="studio-start" className="text-base font-semibold tracking-tight">
                  What do you want to do?
                </h2>
                <p className="mt-0.5 text-xs text-muted">One click runs it. Each one takes under a minute.</p>
                <div className="mt-4">{starterGrid(false)}</div>
              </section>

              <section className={card} aria-labelledby="studio-form">
                <h2 id="studio-form" className="text-base font-semibold tracking-tight">
                  Make it yours
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  {spec.title}. Choose a few options and we write the request for you.
                </p>
                <div className="mt-4">
                  <MakeItYours key={agent.slug} spec={spec} disabled={running} onStart={start} />
                </div>
              </section>

              {recording && (
                <section className={cx(card, "flex flex-wrap items-center justify-between gap-4")} aria-labelledby="studio-recorded">
                  <div className="min-w-0 max-w-md">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 id="studio-recorded" className="text-base font-semibold tracking-tight">
                        Not sure yet? Watch a run first
                      </h2>
                      <StatusPill status="recorded" />
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      A real run we saved earlier, replayed here. It is always labelled as a recording.{" "}
                      {recordingFacts(recording)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                      ariaLabel="Replay speed"
                      value={String(replaySpeed)}
                      onChange={(v) => setReplaySpeed(v === "3" ? 3 : 1)}
                      options={[
                        { value: "1", label: "Real time" },
                        { value: "3", label: "3×" },
                      ]}
                    />
                    <Button
                      icon="history"
                      onClick={() => {
                        setHistoryId(null);
                        replay(recording, replaySpeed);
                      }}
                    >
                      Watch a recorded run
                    </Button>
                  </div>
                </section>
              )}

              {/* Free text. Sticky and compact on phones while nothing runs. */}
              <div className="sticky bottom-0 z-10 -mx-4 border-t border-hairline bg-background px-4 py-3 sm:mx-0 lg:static lg:border-0 lg:bg-transparent lg:p-0">
                <h2 className="sr-only lg:not-sr-only lg:mb-2 lg:text-base lg:font-semibold lg:tracking-tight">
                  Or write your own
                </h2>
                {freeText}
              </div>
            </>
          )}

          {!idle && (
            <div ref={runRef} className="scroll-mt-20 space-y-5">
              <RunStrip status={run.status} elapsedMs={elapsedMs} steps={run.steps.length} sources={data.sources.length} />

              {replayLabel && (
                <p className="flex flex-wrap items-center gap-2 rounded-lg border border-hue-violet/30 bg-hue-violet/10 px-3 py-2 text-xs text-foreground">
                  <StatusPill status="recorded" />
                  <span>{replayLabel}</span>
                </p>
              )}
              {run.mode === "history" && (
                <p className="rounded-lg border border-hairline px-3 py-2 text-xs text-muted">
                  From your history. This is a saved run, shown read-only.
                </p>
              )}

              <section className={card} aria-label="Your request">
                <p className="text-xs font-medium text-muted">You asked</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{run.prompt}</p>
              </section>

              <section className={card} aria-labelledby="studio-steps">
                <div className="flex items-center justify-between gap-3">
                  <h2 id="studio-steps" className="text-base font-semibold tracking-tight">
                    What the agent is doing
                  </h2>
                  {running && (
                    <Button variant="secondary" size="sm" icon="square" onClick={stop}>
                      Stop
                    </Button>
                  )}
                </div>
                <div className="mt-4" aria-live="polite">
                  {run.steps.length === 0 && running && (
                    <p className="text-sm text-muted">Getting started. The first step shows up here in a moment.</p>
                  )}
                  {run.steps.length === 0 && !running && (
                    <p className="text-sm text-muted">
                      {run.mode === "history"
                        ? "This run did not use any tools."
                        : "The agent answered directly, without using any tools."}
                    </p>
                  )}
                  <StepTimeline steps={run.steps} mode={run.mode} link={data.link} nowMs={running ? elapsedMs : undefined} />
                </div>
              </section>

              {run.status === "stopped" && (
                <p className="rounded-lg border border-hue-amber/30 bg-hue-amber/10 px-3 py-2 text-sm text-warn-soft" role="status">
                  You stopped this run. Nothing more will be added.
                  {run.answer ? " The answer so far is shown below." : ""}
                </p>
              )}

              {run.status === "error" && (
                <section className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4 sm:p-5" role="alert">
                  <h2 className="text-base font-semibold text-foreground">That did not work this time</h2>
                  <p className="mt-1 text-sm text-foreground/90">{run.error}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button icon="refresh" onClick={retry}>
                      Retry
                    </Button>
                    {recording && (
                      <Button variant="secondary" icon="history" onClick={() => replay(recording, replaySpeed)}>
                        Watch a recorded run instead
                      </Button>
                    )}
                    <Button variant="ghost" onClick={reset}>
                      Back to starters
                    </Button>
                  </div>
                </section>
              )}

              {(run.answer || data.plainSources.length > 0 || data.videos.length > 0) && (
                <section className={card} aria-labelledby="studio-answer">
                  <h2 id="studio-answer" className="mb-3 text-base font-semibold tracking-tight">
                    Answer
                  </h2>
                  <AnswerView answer={run.answer} running={running} data={data} />
                </section>
              )}

              {(finished || run.status === "stopped") && run.answer && (
                <TurnActions
                  agentName={agent.name}
                  agentSlug={agent.slug}
                  prompt={run.prompt}
                  answer={run.answer}
                  sources={data.sources}
                  modelLabel={run.modelLabel}
                  linkHref={`/chat?agent=${encodeURIComponent(agent.slug)}`}
                  linkLabel="Open in Chat"
                  extra={
                    canFollowUp ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="chat"
                        onClick={() => document.getElementById("studio-follow")?.focus()}
                      >
                        Ask a follow-up
                      </Button>
                    ) : null
                  }
                />
              )}

              {finished && (
                <section className={`${card} ${HUE_CARD_BORDER.green}`} aria-labelledby="studio-finish">
                  <div className="flex items-center gap-3">
                    <FinishCheck />
                    <div className="min-w-0">
                      <h2 id="studio-finish" className="text-base font-semibold tracking-tight">
                        {run.mode === "history"
                          ? "Saved run"
                          : `Done in ${formatDuration(run.finishedMs ?? elapsedMs)}, ${run.steps.length} ${
                              run.steps.length === 1 ? "step" : "steps"
                            }, ${data.sources.length} ${data.sources.length === 1 ? "source" : "sources"}`}
                      </h2>
                      <p className="text-xs text-muted">
                        {run.mode === "replay"
                          ? "That was a recording. Try it live with your own question."
                          : run.modelLabel
                            ? `Answered by ${run.modelLabel}. What would you like to try next?`
                            : "What would you like to try next?"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4">
                    <NextChips
                      followUps={canFollowUp ? followUpsFor(agent.slug) : []}
                      handoffs={run.answer ? handoffs : []}
                      onFollowUp={startFollowUp}
                      handoffHref={(h) => handoffHref(h.slug, h.prompt)}
                      nameOf={nameOf}
                    />
                  </div>

                  {canFollowUp && (
                    <form
                      className="mt-4 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        startFollowUp(followUp);
                      }}
                    >
                      <label htmlFor="studio-follow" className="sr-only">
                        Ask a follow-up question
                      </label>
                      <TextInput
                        id="studio-follow"
                        value={followUp}
                        onChange={(e) => setFollowUp(e.target.value)}
                        placeholder="Or ask your own follow-up…"
                        className="min-w-0 flex-1"
                      />
                      <Button type="submit" icon="send" disabled={!followUp.trim()}>
                        Send
                      </Button>
                    </form>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-4">
                    {run.mode === "history" && (
                      <Button icon="refresh" onClick={() => start(run.prompt)}>
                        Run it again
                      </Button>
                    )}
                    <Button variant="secondary" icon="plus" onClick={reset}>
                      Start something new
                    </Button>
                  </div>
                </section>
              )}

              {run.status === "stopped" && (
                <Button variant="secondary" icon="plus" onClick={reset}>
                  Start something new
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Side column */}
        <aside className="min-w-0 space-y-5">
          {!idle && (
            <section className={card} aria-labelledby="studio-another">
              <h2 id="studio-another" className="text-base font-semibold tracking-tight">
                Try another starter
              </h2>
              <div className="mt-3">{starterGrid(true)}</div>
            </section>
          )}

          <section className={card} aria-labelledby="studio-history">
            <div className="flex items-center justify-between gap-3">
              <h2 id="studio-history" className="text-base font-semibold tracking-tight">
                Your past runs
              </h2>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((v) => !v)}
                className="lg:hidden"
              >
                {historyOpen ? "Hide" : "Show"}
              </Button>
            </div>
            <div className={`mt-3 ${historyOpen ? "block" : "hidden"} lg:block`}>
              <HistoryPanel
                agentId={agent.id}
                refreshKey={finished && run.mode === "live" ? `${run.prompt}:${run.finishedMs}` : "idle"}
                activeId={historyId}
                disabled={running}
                onOpen={async (id) => {
                  const ok = await loadHistory(id);
                  if (ok) {
                    setHistoryId(id);
                    runRef.current?.scrollIntoView({ block: "start" });
                  }
                  return ok;
                }}
              />
            </div>
          </section>

          <p className="px-1 text-xs text-muted">Every step, time and source on this page comes from a real run.</p>
        </aside>
      </div>
    </div>
  );
}
