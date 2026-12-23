"use client";

// One assistant reply in Chat, top to bottom:
//   live steps strip -> honest notes -> answer (video cards, text, sources)
//   -> which model answered -> Copy / Download / Open on its page
//   -> "Try this next" chips and hand-off links (latest reply only).
// Everything comes from the real stream; an unfinished reply shows only what
// has actually arrived so far.

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { formatDuration } from "@/components/studio/tool-meta";
import type { RunState } from "@/components/studio/use-studio-run";
import { Term } from "@/components/term";
import type { Handoff } from "@/lib/studio-presets";

import { AnswerView, useResultData } from "./answer-view";
import { buildHandoffPrompt, replyFacts } from "./format";
import type { MessageFile } from "./message-parts";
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
  onOpenFile,
  onFollowUp,
  onRetry,
  onAskAgain,
  chatHandoffHref,
  studioHref,
}: {
  agent: { slug: string; name: string };
  turn: ChatTurnView;
  isLatest: boolean;
  followUps: string[];
  handoffs: Handoff[];
  nameOf: (slug: string) => string;
  onOpenFile: (f: MessageFile) => void;
  onFollowUp: (text: string) => void;
  /** Latest turn only: drops the failed reply and asks again. */
  onRetry: () => void;
  /** An older failed turn: sends its question as a new one at the end, deletes nothing. */
  onAskAgain: (prompt: string) => void;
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
  const facts = replyFacts(run.usage);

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
        <AnswerView answer={run.answer} running={running} data={data} onOpenFile={onOpenFile} />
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
            <Button size="sm" variant="secondary" icon="refresh" onClick={isLatest ? onRetry : () => onAskAgain(turn.prompt)}>
              {isLatest ? "Try again" : "Ask this again"}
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

      {finished && (run.modelLabel || facts.read) ? (
        <p className="text-[13px] leading-relaxed tabular-nums text-muted">
          {run.modelLabel ? (
            <>
              Answered by <span className="text-foreground/90">{run.modelLabel}</span>
              {facts.seconds ? ` in ${facts.seconds}` : ""}.
            </>
          ) : null}
          {facts.read && facts.wrote ? (
            <>
              {" "}
              It read {facts.read} <Term k="tokens">tokens</Term> and wrote {facts.wrote}
              {facts.cost ? `, for ${facts.cost}` : ""}.
            </>
          ) : null}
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
          linkLabel="Open on its page"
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
