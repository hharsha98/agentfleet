"use client";

// The result side of the studio: the answer as a document (or the agent's own
// lens when it has one), its sources, the things you can do with it, and what
// to do next. Earlier turns of the same conversation fold into small cards
// above, so a follow-up adds to the page instead of wiping it.

import { useId, useState, type ReactNode } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { FoundSources } from "@/components/lenses/research/evidence-lens";
import type { AgentLens } from "@/components/lenses/types";
import { LitLink } from "@/components/room";
import { useResultData, type ResultData } from "@/components/results/answer-view";
import { DocumentView } from "@/components/results/document-view";
import { withoutSourceList } from "@/components/results/source-list";
import { YoutubeCards } from "@/components/results/youtube-cards";
import type { Handoff } from "@/lib/studio-presets";

import { shortTitle } from "./history-model";
import type { RunState } from "./run-state";
import { spokenDuration } from "./stage-model";

/** Lens, document and sources of one turn. Used for the open turn and for folded ones. */
export function TurnResult({
  run,
  data,
  lens,
  busy,
  onAsk,
}: {
  run: RunState;
  data: ResultData;
  lens: AgentLens;
  busy: boolean;
  onAsk: (text: string) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const fullId = useId();
  const lensId = `${useId()}-lens`;
  const running = run.status === "running";
  const hasAnswer = run.answer.trim().length > 0;
  const settled = run.status === "done" || run.status === "stopped";
  const lensOn = Boolean(lens.Lens) && settled && hasAnswer;
  const covers = lensOn && (lens.coversAnswer?.(run) ?? false);
  const shows = lensOn ? lens.shows?.(run) : undefined;
  const hasVideos = !running && data.videos.length > 0;
  const folds = covers === true || hasVideos;
  const text = shows?.sources ? withoutSourceList(run.answer, data.sources.map((s) => s.url)) : run.answer;

  return (
    <div className="space-y-10">
      {lensOn && lens.Lens ? (
        <div id={lensId} className="scroll-mt-24">
          <lens.Lens run={run} data={data} busy={busy} onAsk={onAsk} />
        </div>
      ) : null}

      {hasVideos && !lensOn ? <YoutubeCards videos={data.videos} link={data.link} /> : null}

      {hasAnswer && covers !== "whole" ? (
        <div>
          {folds ? (
            <button
              type="button"
              aria-expanded={showFull}
              aria-controls={fullId}
              onClick={() => setShowFull((v) => !v)}
              className="kit-t kit-focus inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-foreground hover:bg-white/[0.05]"
            >
              <Icon name="chevron-down" className={cx("h-4 w-4", showFull && "rotate-180")} />
              {showFull ? "Hide the full text" : "Show the full text"}
            </button>
          ) : null}
          <div id={fullId} hidden={folds && !showFull} className={folds ? "mt-3" : undefined}>
            <DocumentView
              text={text}
              running={running}
              link={data.link}
              hides={shows ? { ...shows, anchorId: lensId } : undefined}
            />
          </div>
        </div>
      ) : null}

      {shows?.sources ? null : <FoundSources sources={data.plainSources} answer={run.answer} />}
    </div>
  );
}

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth"];

/** An earlier turn, folded. Click to read it again, in place. `position` counts the questions of this run from 0. */
export function TurnCard({
  run,
  lens,
  busy,
  onAsk,
  position = 0,
}: {
  run: RunState;
  lens: AgentLens;
  busy: boolean;
  onAsk: (text: string) => void;
  position?: number;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const data = useResultData(run.steps, run.answer, false);
  const took = run.mode !== "history" && run.finishedMs ? spokenDuration(run.finishedMs) : "";
  return (
    <section className="room-panel overflow-hidden">
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
          className="kit-t kit-focus flex min-h-14 w-full items-center gap-3 px-5 py-3 text-left hover:bg-white/[0.03]"
        >
          <span className="min-w-0 flex-1 text-[15px] leading-snug text-foreground">
            <span className="block text-[13px] text-muted">Your {ORDINALS[position] ?? `number ${position + 1}`} question</span>
            “{shortTitle(run.prompt, 70)}”
            <span className="block text-[13px] text-muted">
              {run.answer.trim() ? (took ? `Answered in ${took}` : "Answered") : "No answer"}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-foreground/90">
            {open ? "Hide the answer" : "Show the answer"}
            <Icon name="chevron-down" className={cx("h-4 w-4 text-muted", open && "rotate-180")} />
          </span>
        </button>
      </h3>
      {open ? (
        <div id={bodyId} className="border-t border-hairline p-5 sm:p-6">
          <TurnResult run={run} data={data} lens={lens} busy={busy} onAsk={onAsk} />
        </div>
      ) : null}
    </section>
  );
}

export function ErrorPanel({
  message,
  onRetry,
  onWatch,
  onBack,
}: {
  message: string | undefined;
  onRetry: () => void;
  onWatch: (() => void) | null;
  onBack: () => void;
}) {
  return (
    <section className="rounded-2xl border border-hue-red/30 bg-hue-red/[0.08] p-5 sm:p-6" role="alert">
      <h2 className="text-[20px] font-medium text-foreground">That did not work this time</h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-foreground/90">{plainMessage(message ?? "")}</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button icon="refresh" onClick={onRetry}>
          Try again
        </Button>
        {onWatch ? (
          <Button variant="secondary" icon="history" onClick={onWatch}>
            Watch a real run instead
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onBack}>
          Back to the start
        </Button>
      </div>
    </section>
  );
}

/** What to do after an answer: follow-up chips, your own question, and who to hand it to. */
export function NextSteps({
  run,
  canFollowUp,
  followUps,
  handoffs,
  nameOf,
  handoffHref,
  onFollowUp,
  note,
}: {
  run: RunState;
  canFollowUp: boolean;
  followUps: string[];
  handoffs: Handoff[];
  nameOf: (slug: string) => string;
  handoffHref: (h: Handoff) => string;
  onFollowUp: (text: string) => void;
  note: ReactNode;
}) {
  const [text, setText] = useState("");
  const hasAnswer = run.answer.trim().length > 0;
  return (
    <section aria-labelledby="studio-next" className="space-y-6">
      <h2 id="studio-next" className="text-xl font-medium tracking-tight text-foreground">
        What next?
      </h2>

      {note}

      {canFollowUp ? (
        <div>
          <ul className="mb-4 flex list-none flex-wrap gap-2 p-0" aria-label="Ideas for a follow-up">
            {followUps.map((f) => (
              <li key={f}>
                <button
                  type="button"
                  onClick={() => onFollowUp(f)}
                  className="kit-t kit-focus kit-press min-h-10 rounded-[20px] border border-hairline px-3.5 py-2 text-left text-[14px] leading-snug text-foreground hover:border-white/25 hover:bg-white/[0.05]"
                >
                  {f}
                </button>
              </li>
            ))}
          </ul>
          <form
            className="sticky bottom-0 z-10 -mx-4 flex gap-2 border-t border-hairline bg-background px-4 py-3 sm:mx-0 lg:static lg:border-0 lg:bg-transparent lg:p-0"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              onFollowUp(text);
              setText("");
            }}
          >
            <label htmlFor="studio-follow" className="sr-only">
              Ask a follow-up question
            </label>
            <TextInput
              id="studio-follow"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ask your own follow-up"
              className="min-w-0 flex-1"
            />
            <Button type="submit" icon="send" disabled={!text.trim()}>
              Send
            </Button>
          </form>
        </div>
      ) : null}

      {hasAnswer && handoffs.length > 0 ? (
        <div>
          <h3 className="mb-3 text-[15px] font-medium text-foreground">Hand it to another agent</h3>
          <ul className="grid list-none gap-3 p-0 sm:grid-cols-2">
            {handoffs.map((h) => (
              <li key={h.slug}>
                <LitLink
                  href={handoffHref(h)}
                  className="kit-press group flex min-h-16 items-center gap-3 rounded-xl border border-hairline bg-white/[0.02] p-3.5"
                >
                  <AgentGlyph slug={h.slug} name={nameOf(h.slug)} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium leading-snug text-foreground">{nameOf(h.slug)}</span>
                    <span className="block text-[13px] leading-snug text-muted">{h.label}</span>
                  </span>
                  <Icon name="arrow-right" className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5" />
                </LitLink>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** The server's wording, without the long dash the page never shows. */
function plainMessage(text: string): string {
  return text.replace(/\s+[\u2014\u2013]\s+/g, ". ").replace(/[\u2014\u2013]/g, "-");
}
