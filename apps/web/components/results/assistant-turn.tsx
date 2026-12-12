"use client";

// One assistant reply in Chat, top to bottom:
//   live steps strip -> honest notes -> answer (video cards, text, sources)
//   -> which model answered -> Copy / Download / Open in studio
//   -> "Try this next" chips and hand-off links (latest reply only).
// Everything comes from the real stream; an unfinished reply shows only what
// has actually arrived so far.

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { formatDuration } from "@/components/studio/tool-meta";
import type { RunState } from "@/components/studio/use-studio-run";
import type { Artifact } from "@/lib/artifacts";
import type { Handoff } from "@/lib/studio-presets";

import { AnswerView, useResultData } from "./answer-view";
import { buildHandoffPrompt, usageParts } from "./format";
import { NextChips } from "./next-chips";
import { NoticeLines, StepsStrip } from "./steps-strip";
import { TurnActions } from "./turn-actions";
import { useRunClock } from "./use-run-clock";

export type ChatTurnView = { prompt: string; run: RunState; startPerf: number };

export function AssistantTurn({
  agent,
  turn,
  isLatest,
  followUps,
  handoffs,
  nameOf,
  onOpenArtifact,
  onFollowUp,
  onRetry,
  chatHandoffHref,
  studioHref,
}: {
  agent: { slug: string; name: string };
  turn: ChatTurnView;
  isLatest: boolean;
  followUps: string[];
  handoffs: Handoff[];
  nameOf: (slug: string) => string;
  onOpenArtifact: (a: Artifact) => void;
  onFollowUp: (text: string) => void;
  onRetry: () => void;
  /** Builds /chat?agent=...&prompt=... for a hand-off chip. */
  chatHandoffHref: (slug: string, prompt: string) => string;
  /** /agents/<slug>?prompt=... so the studio opens with this question ready. */
  studioHref: string;
}) {
  const { run } = turn;
  const running = run.status === "running";
  const nowMs = useRunClock(running, turn.startPerf);
  const data = useResultData(run.steps, run.answer, running);
  const hasTools = run.steps.some((s) => s.kind === "tool");
  const finished = run.status === "done" || run.status === "stopped";
  const usage = usageParts(run.usage);

  return (
    <div className="min-w-0 space-y-3">
      <p className="flex items-center gap-2 text-xs text-muted">
        <AgentGlyph slug={agent.slug} name={agent.name} size="sm" />
        <span className="font-medium text-foreground/90">{agent.name}</span>
      </p>

      <StepsStrip steps={run.steps} link={data.link} nowMs={running ? nowMs : undefined} />
      <NoticeLines steps={run.steps} />

      {running && !run.answer && !hasTools ? (
        <p className="text-sm text-muted" aria-live="polite">
          Getting started. The first step shows up here in a moment.
        </p>
      ) : null}

      {run.answer || data.plainSources.length > 0 || data.videos.length > 0 ? (
        <AnswerView answer={run.answer} running={running} data={data} onOpenArtifact={onOpenArtifact} />
      ) : null}

      {run.status === "stopped" ? (
        <p className="rounded-lg border border-hue-amber/30 bg-hue-amber/10 px-3 py-2 text-sm text-warn-soft" role="status">
          You stopped this reply. Nothing more will be added.
        </p>
      ) : null}

      {run.status === "error" ? (
        <div className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-3" role="alert">
          <p className="text-sm font-medium text-foreground">That did not work this time</p>
          <p className="mt-1 text-sm text-foreground/90">{run.error}</p>
          <div className="mt-3">
            <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          </div>
        </div>
      ) : null}

      {running ? (
        <p className="text-xs text-muted">
          <span aria-live="polite">{run.answer ? "Writing the answer." : hasTools ? "Working." : ""}</span>{" "}
          <span className="tabular-nums">{formatDuration(nowMs)}</span>
        </p>
      ) : null}

      {finished && run.modelLabel ? (
        <p className="text-xs text-muted">
          Answered by <span className="text-foreground/90">{run.modelLabel}</span>
        </p>
      ) : null}
      {usage.length > 0 ? (
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-muted">
          {usage.map((u) => (
            <span key={u}>{u}</span>
          ))}
        </p>
      ) : null}

      {finished && run.answer ? (
        <TurnActions
          agentName={agent.name}
          agentSlug={agent.slug}
          prompt={turn.prompt}
          answer={run.answer}
          sources={data.sources}
          modelLabel={run.modelLabel}
          linkHref={studioHref}
          linkLabel="Open in studio"
        />
      ) : null}

      {isLatest && finished && run.answer ? (
        <NextChips
          followUps={followUps}
          handoffs={handoffs}
          onFollowUp={onFollowUp}
          handoffHref={(h) => chatHandoffHref(h.slug, buildHandoffPrompt(h.prompt, run.answer))}
          nameOf={nameOf}
        />
      ) : null}
    </div>
  );
}
