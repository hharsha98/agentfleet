"use client";

// Agent Studio: the guided page for one agent. Idle = a friendly start
// (preset cards, a small form, a free-text box). Running = a live step
// timeline built from real stream frames. Done = the answer, sources and
// clear next steps. Errors always say what happened and offer Retry.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import { MessageMarkdown } from "@/components/message-markdown";
import { HUE_CARD_BORDER } from "@/components/ui/glow";
import { getStudioConfig, toolWords } from "@/lib/studio-presets";

import { HistoryPanel } from "./history-panel";
import { MakeItYours } from "./make-it-yours";
import { FinishCheck, RunStrip, StepTimeline } from "./timeline";
import { buildMarkdown, formatDuration, hostOf, type Source } from "./tool-meta";
import { parseRecording, useStudioRun } from "./use-studio-run";

export type StudioAgent = {
  id: string;
  slug: string;
  name: string;
  description: string;
  model: string;
  tools: string[];
};

const card = "af-card bg-surface-1 p-4 sm:p-5";
const btnPrimary =
  "min-h-10 cursor-pointer rounded-md bg-accent px-4 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-40";
const btnGhost =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-hairline px-3.5 text-sm text-muted transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40";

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

function PlayGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-hue-red" fill="currentColor" aria-hidden>
      <path d="M8 5.5v13a1 1 0 001.5.86l10.5-6.5a1 1 0 000-1.72L9.5 4.64A1 1 0 008 5.5z" />
    </svg>
  );
}

function SourcesList({ sources }: { sources: Source[] }) {
  return (
    <ul className="space-y-1.5">
      {sources.map((s) => (
        <li key={s.url}>
          <a
            href={s.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-10 items-start gap-2 rounded-md border border-hairline px-3 py-2 transition-colors duration-200 hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="mt-1">{s.youtube ? <PlayGlyph /> : <span className="block h-3.5 w-3.5" />}</span>
            <span className="min-w-0">
              <span className="block break-words text-sm text-foreground">{s.title || s.domain}</span>
              <span className="block truncate font-mono text-[11px] text-muted">{s.title ? s.domain : hostOf(s.url)}</span>
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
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
  const hue = AGENT_VISUALS[agent.slug]?.hue ?? hueForSlug(agent.slug);
  const {
    run,
    sources,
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
  const [copied, setCopied] = useState(false);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const runRef = useRef<HTMLDivElement>(null);
  const followRef = useRef<HTMLInputElement>(null);

  const idle = run.status === "idle";
  const running = run.status === "running";
  const finished = run.status === "done";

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

  async function copyAnswer() {
    try {
      await navigator.clipboard.writeText(run.answer);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked: nothing else to do
    }
  }

  function downloadMarkdown() {
    const md = buildMarkdown({
      agentName: agent.name,
      prompt: run.prompt,
      answer: run.answer,
      sources,
      modelLabel: run.modelLabel,
    });
    const url = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${agent.slug}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handoffHref(slug: string, prompt: string): string {
    const context = run.answer.trim().slice(0, 1200);
    const full = context ? `${prompt}\n\nHere is the result to work from:\n${context}` : prompt;
    return `/agents/${slug}?prompt=${encodeURIComponent(full)}`;
  }

  const handoffs = config.handoffs.filter((h) => agents.some((a) => a.slug === h.slug));
  const nameOf = (slug: string) => agents.find((a) => a.slug === slug)?.name ?? humanize(slug);

  const toolChips = agent.tools.length
    ? agent.tools.map(toolWords)
    : ["Answers from the AI model alone"];

  const replayLabel =
    run.mode === "replay" && recording
      ? `Recorded run · captured ${formatCaptured(recording.captured_at)}${
          recording.real_duration_ms ? ` · the real run took ${formatDuration(recording.real_duration_ms)}` : ""
        }${speed === 3 ? " · replayed at 3×" : ""}`
      : null;

  const starterGrid = (compact: boolean) => (
    <div className={`grid gap-3 ${compact ? "" : "sm:grid-cols-2"}`}>
      {config.presets.map((p) => (
        <button
          key={p.title}
          type="button"
          disabled={running}
          onClick={() => start(p.prompt)}
          className="af-hover-nav group min-h-14 cursor-pointer rounded-lg border border-hairline p-3.5 text-left transition-colors duration-200 hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-foreground">{p.title}</span>
            <span className="shrink-0 text-xs text-accent" aria-hidden>
              Run →
            </span>
          </span>
          {!compact && (
            <span className="mt-1 line-clamp-3 block text-xs leading-relaxed text-muted">{p.prompt}</span>
          )}
        </button>
      ))}
    </div>
  );

  const freeText = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) start(draft);
      }}
      className="flex flex-col gap-2 sm:flex-row"
    >
      <label htmlFor="studio-free" className="sr-only">
        Ask {agent.name} anything
      </label>
      <textarea
        id="studio-free"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={2}
        maxLength={4000}
        placeholder={`Or ask ${agent.name} anything in your own words…`}
        className="min-h-12 flex-1 resize-y rounded-md border border-hairline bg-background px-3 py-2 text-sm outline-none transition-colors duration-200 placeholder:text-muted focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
      />
      <button type="submit" disabled={!draft.trim() || running} className={`${btnPrimary} sm:self-stretch sm:px-6`}>
        Start
      </button>
    </form>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/agents"
        className="inline-flex min-h-10 items-center gap-1 text-sm text-muted transition-colors duration-200 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span aria-hidden>←</span> All agents
      </Link>

      {/* Header */}
      <header className={`${card} ${HUE_CARD_BORDER[hue]} mt-2`}>
        <div className="flex items-start gap-3.5">
          <AgentGlyph slug={agent.slug} name={agent.name} size="md" className="mt-0.5 !h-11 !w-11" />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{agent.name}</h1>
            <p className="mt-1 text-sm text-muted">{config.value}</p>
          </div>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {toolChips.map((t) => (
            <li key={t} className="rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-muted">
              {t}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">
          {finished && run.modelLabel
            ? `Answered by ${run.modelLabel}.`
            : "Runs on free AI models. If one is busy, the studio switches to another and tells you."}
        </p>
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {idle && (
            <>
              {initialPrompt && (
                <p className="rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-sm" role="status">
                  Your prompt is ready below. Read it, change anything you like, then press Start.
                </p>
              )}

              <section className={card} aria-labelledby="studio-start">
                <h2 id="studio-start" className="text-base font-semibold tracking-tight">
                  Pick a starter
                </h2>
                <p className="mt-0.5 text-xs text-muted">One click runs it. Each one takes under a minute.</p>
                <div className="mt-4">{starterGrid(false)}</div>
              </section>

              {config.form && (
                <section className={card} aria-labelledby="studio-form">
                  <h2 id="studio-form" className="text-base font-semibold tracking-tight">
                    Make it yours
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">Choose a few options and we write the prompt for you.</p>
                  <div className="mt-4">
                    <MakeItYours kind={config.form} disabled={running} onStart={start} />
                  </div>
                </section>
              )}

              {recording && (
                <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold tracking-tight">Not sure yet? Watch a run first</h2>
                    <p className="mt-0.5 text-xs text-muted">
                      A real run we saved earlier, replayed here. It is always labelled as a recording.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex overflow-hidden rounded-md border border-hairline" role="group" aria-label="Replay speed">
                      {([1, 3] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={replaySpeed === r}
                          onClick={() => setReplaySpeed(r)}
                          className={`min-h-10 min-w-12 cursor-pointer px-3 text-sm transition-colors duration-200 ${
                            replaySpeed === r ? "bg-accent/15 text-foreground" : "text-muted hover:text-foreground"
                          }`}
                        >
                          {r === 1 ? "Real time" : "3×"}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className={btnPrimary}
                      onClick={() => {
                        setHistoryId(null);
                        replay(recording, replaySpeed);
                      }}
                    >
                      Watch a recorded run
                    </button>
                  </div>
                </section>
              )}

              {/* Free text. Sticky and compact on phones while nothing runs. */}
              <div className="sticky bottom-0 z-10 -mx-4 border-t border-hairline bg-background px-4 py-3 sm:mx-0 lg:static lg:border-0 lg:bg-transparent lg:p-0">
                {freeText}
              </div>
            </>
          )}

          {!idle && (
            <div ref={runRef} className="scroll-mt-20 space-y-5">
              <RunStrip status={run.status} elapsedMs={elapsedMs} steps={run.steps.length} sources={sources.length} />

              {replayLabel && (
                <p className="rounded-md border border-hue-amber/30 bg-hue-amber/10 px-3 py-2 text-xs text-hue-amber">
                  {replayLabel}
                </p>
              )}
              {run.mode === "history" && (
                <p className="rounded-md border border-hairline px-3 py-2 text-xs text-muted">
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
                    <button type="button" onClick={stop} className={btnGhost}>
                      Stop
                    </button>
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
                  <StepTimeline steps={run.steps} mode={run.mode} />
                </div>
              </section>

              {run.status === "stopped" && (
                <p className="rounded-md border border-hue-amber/30 bg-hue-amber/10 px-3 py-2 text-sm text-hue-amber" role="status">
                  You stopped this run. Nothing more will be added.
                  {run.answer ? " The answer so far is shown below." : ""}
                </p>
              )}

              {run.status === "error" && (
                <section className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-4 sm:p-5" role="alert">
                  <h2 className="text-base font-semibold text-foreground">That did not work this time</h2>
                  <p className="mt-1 text-sm text-foreground/90">{run.error}</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" onClick={retry} className={btnPrimary}>
                      Retry
                    </button>
                    {recording && (
                      <button
                        type="button"
                        className={btnGhost}
                        onClick={() => replay(recording, replaySpeed)}
                      >
                        Watch a recorded run instead
                      </button>
                    )}
                    <button type="button" onClick={reset} className={btnGhost}>
                      Back to starters
                    </button>
                  </div>
                </section>
              )}

              {run.answer && (
                <section className={card} aria-labelledby="studio-answer">
                  <h2 id="studio-answer" className="text-base font-semibold tracking-tight">
                    Answer
                  </h2>
                  <div className="mt-3 text-sm leading-relaxed">
                    <MessageMarkdown text={run.answer} />
                  </div>
                </section>
              )}

              {sources.length > 0 && (
                <section className={card} aria-labelledby="studio-sources">
                  <h2 id="studio-sources" className="text-base font-semibold tracking-tight">
                    Sources
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">Links found in what the agent read and wrote.</p>
                  <div className="mt-3">
                    <SourcesList sources={sources} />
                  </div>
                </section>
              )}

              {(finished || run.status === "stopped") && run.answer && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={copyAnswer} className={btnGhost}>
                    {copied ? "Copied" : "Copy answer"}
                  </button>
                  <button type="button" onClick={downloadMarkdown} className={btnGhost}>
                    Download .md
                  </button>
                  {canFollowUp && (
                    <button type="button" onClick={() => followRef.current?.focus()} className={btnGhost}>
                      Ask a follow-up
                    </button>
                  )}
                  <Link href={`/chat?agent=${encodeURIComponent(agent.slug)}`} className={btnGhost}>
                    Open in Chat
                  </Link>
                </div>
              )}

              {finished && (
                <section className={`${card} ${HUE_CARD_BORDER.green}`} aria-labelledby="studio-finish">
                  <div className="flex items-center gap-3">
                    <FinishCheck />
                    <div className="min-w-0">
                      <h2 id="studio-finish" className="text-base font-semibold tracking-tight">
                        {run.mode === "history"
                          ? "Saved run"
                          : `Done in ${formatDuration(run.finishedMs ?? elapsedMs)} · ${run.steps.length} ${
                              run.steps.length === 1 ? "step" : "steps"
                            } · ${sources.length} ${sources.length === 1 ? "source" : "sources"}`}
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

                  {canFollowUp && (
                    <div className="mt-4">
                      <p className="text-xs font-medium text-muted">Try this next</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {config.followUps.map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => startFollowUp(f)}
                            className="min-h-10 cursor-pointer rounded-full border border-hairline px-3.5 py-1.5 text-left text-sm text-muted transition-colors duration-200 hover:border-accent/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                      <form
                        className="mt-3 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          startFollowUp(followUp);
                        }}
                      >
                        <label htmlFor="studio-follow" className="sr-only">
                          Ask a follow-up question
                        </label>
                        <input
                          id="studio-follow"
                          ref={followRef}
                          value={followUp}
                          onChange={(e) => setFollowUp(e.target.value)}
                          placeholder="Or ask your own follow-up…"
                          className="min-h-10 min-w-0 flex-1 rounded-md border border-hairline bg-transparent px-3 text-sm outline-none transition-colors duration-200 placeholder:text-muted focus:border-accent focus-visible:ring-2 focus-visible:ring-accent/30"
                        />
                        <button type="submit" disabled={!followUp.trim()} className={btnPrimary}>
                          Send
                        </button>
                      </form>
                    </div>
                  )}

                  {handoffs.length > 0 && run.answer && (
                    <div className="mt-4">
                      <p className="text-xs font-medium text-muted">Hand this to another agent</p>
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {handoffs.map((h) => (
                          <Link
                            key={h.slug + h.label}
                            href={handoffHref(h.slug, h.prompt)}
                            className="af-hover-nav flex min-h-14 items-center gap-3 rounded-lg border border-hairline p-3 transition-colors duration-200 hover:bg-white/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <AgentGlyph slug={h.slug} name={nameOf(h.slug)} size="sm" />
                            <span className="min-w-0">
                              <span className="block text-sm text-foreground">{h.label}</span>
                              <span className="block text-[11px] text-muted">Opens {nameOf(h.slug)}</span>
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-4">
                    {run.mode === "history" && (
                      <button type="button" className={btnPrimary} onClick={() => start(run.prompt)}>
                        Run it again
                      </button>
                    )}
                    <button type="button" className={btnGhost} onClick={reset}>
                      Start something new
                    </button>
                  </div>
                </section>
              )}

              {run.status === "stopped" && (
                <button type="button" className={btnGhost} onClick={reset}>
                  Start something new
                </button>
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

          <section className={card}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold tracking-tight">Your past runs</h2>
              <button
                type="button"
                aria-expanded={historyOpen}
                onClick={() => setHistoryOpen((v) => !v)}
                className="min-h-10 cursor-pointer rounded-md px-2 text-xs text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:hidden"
              >
                {historyOpen ? "Hide" : "Show"}
              </button>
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

          <p className="px-1 text-xs text-muted">
            Every step, time and source on this page comes from a real run.
          </p>
        </aside>
      </div>
    </div>
  );
}
