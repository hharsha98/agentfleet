"use client";

// The left pane, "Your brief": everything you do to tell the agent what you
// want. Three ways in (a one-click starter, a bench for this agent, your own
// words). While a run goes on the pane shows what you asked and a Stop button;
// afterwards it offers to change the request or begin a new one.

import { AGENT_VISUALS } from "@/components/agent-visual";
import { shouldSubmitOnEnter } from "@/components/chat/logic";
import { Button, TextArea } from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import type { AgentLens } from "@/components/lenses/types";
import { ownStartsFor, presetIcon, presetLine, timeHint } from "@/lib/studio-copy";
import type { FormSpec, StudioConfig } from "@/lib/studio-presets";

import { MakeItYours } from "./make-it-yours";
import type { RunState } from "./run-state";
import { formatDuration } from "./tool-meta";

export type BriefTab = "quick" | "bench" | "own";

const MAX_TEXT = 4000;
const NEAR_LIMIT = 3600;

export function BriefPane({
  agent,
  config,
  spec,
  lens,
  tab,
  onTab,
  draft,
  onDraft,
  readyNote,
  run,
  elapsedMs,
  tools,
  onStart,
  onStop,
  onChange,
  onNew,
  onRunAgain,
}: {
  agent: { slug: string; name: string };
  config: StudioConfig;
  spec: FormSpec;
  lens: AgentLens;
  tab: BriefTab;
  onTab: (t: BriefTab) => void;
  draft: string;
  onDraft: (v: string) => void;
  /** The request arrived through a link: say so, once. */
  readyNote: boolean;
  run: RunState;
  elapsedMs: number;
  tools: string[];
  onStart: (prompt: string) => void;
  onStop: () => void;
  /** Put the request back into the text box. */
  onChange: () => void;
  onNew: () => void;
  onRunAgain: () => void;
}) {
  const idle = run.status === "idle";
  const running = run.status === "running";
  const time = timeHint(tools);
  const fallbackIcon: IconName = AGENT_VISUALS[agent.slug]?.icon ?? "zap";

  if (!idle) {
    return (
      <div data-tour="brief" className="room-panel p-5 sm:p-6">
        <h2 className="text-base font-medium text-foreground">Your brief</h2>
        <p className="mt-4 text-[13px] text-muted">
          {run.mode === "history" ? "A saved request" : run.mode === "replay" ? "The recorded request" : "You asked"}
        </p>
        <p className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-wrap break-words text-[15px] leading-relaxed text-foreground">
          {run.prompt}
        </p>

        {running ? (
          <div className="mt-6 flex items-center justify-between gap-3 border-t border-hairline pt-5">
            <p className="text-[13px] text-muted">
              Working for{" "}
              <span className="font-display text-[22px] tabular-nums text-foreground" aria-hidden>
                {formatDuration(elapsedMs)}
              </span>
              <span className="sr-only">a few seconds</span>
            </p>
            <Button variant="secondary" icon="square" onClick={onStop}>
              Stop
            </Button>
          </div>
        ) : (
          <div className="mt-6 flex flex-wrap gap-2 border-t border-hairline pt-5">
            {run.mode === "history" ? (
              <Button icon="refresh" onClick={onRunAgain}>
                Run this again
              </Button>
            ) : (
              <Button variant="secondary" icon="pencil" onClick={onChange}>
                Change it and run again
              </Button>
            )}
            <Button variant="secondary" icon="plus" onClick={onNew}>
              New request
            </Button>
          </div>
        )}
      </div>
    );
  }

  // The desk made for this agent comes first; without one, the one-click starters do.
  const quick = { value: "quick", label: "Quick start" };
  const bench = { value: "bench", label: lens.benchLabel ?? "Make it yours" };
  const options = [...(lens.Bench ? [bench, quick] : [quick, bench]), { value: "own", label: "Write your own" }];

  // A bench with its own picture: heading and controls on the left, the picture
  // beside them from the very top. The bench places its two halves in this grid.
  const ownStage = tab === "bench" && Boolean(lens.benchOwnStage);

  return (
    <div
      data-tour="brief"
      className={`room-panel p-5 sm:p-6 ${
        ownStage ? "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:grid-rows-[auto_auto_1fr] lg:gap-x-10" : ""
      }`}
    >
      <div>
        <h2 className="text-base font-medium text-foreground">Your brief</h2>
        <p className="mt-1 text-[13px] leading-snug text-muted">Tell {agent.name} what you want. Pick the way that suits you.</p>

        <div className="mt-4">
          <div
            role="radiogroup"
            aria-label="How to start"
            className={`grid grid-cols-3 gap-1 rounded-xl border border-hairline bg-surface-0 p-1 ${
              ownStage ? "lg:max-w-[352px]" : ""
            }`}
            onKeyDown={(e) => {
              const i = options.findIndex((o) => o.value === tab);
              const next = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
              if (next === null) return;
              e.preventDefault();
              const o = options[(next + options.length) % options.length];
              onTab(o.value as BriefTab);
              (e.currentTarget.querySelector(`[data-tab="${o.value}"]`) as HTMLElement | null)?.focus();
            }}
          >
            {options.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                data-tab={o.value}
                aria-checked={tab === o.value}
                tabIndex={tab === o.value ? 0 : -1}
                onClick={() => onTab(o.value as BriefTab)}
                className={`kit-t kit-focus kit-press min-h-11 rounded-lg px-1.5 text-center text-[13px] font-medium leading-tight ${
                  tab === o.value ? "bg-surface-3 text-foreground shadow-[var(--e1)]" : "text-muted hover:text-foreground"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        {readyNote ? (
          <p
            className="mt-4 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-[13px] text-foreground"
            role="status"
          >
            Your request is ready. Read it, change anything you like, then press Start.
          </p>
        ) : null}
      </div>

      <div className={ownStage ? "mt-5 lg:contents" : "mt-5"}>
        {tab === "quick" ? (
          <div>
            <p className="mb-3 text-[13px] text-muted">One click runs it.</p>
            <ul className="grid list-none gap-2.5 p-0">
              {config.presets.map((p) => (
                <li key={p.title}>
                  <LitButton
                    disabled={running}
                    onClick={() => onStart(p.prompt)}
                    className="kit-press group flex w-full items-start gap-3 rounded-xl border border-hairline bg-white/[0.02] p-3.5"
                  >
                    <span className="stage-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
                      <span className="room-ink h-[18px] w-[18px]">
                        <Icon name={presetIcon(p.title, fallbackIcon)} className="block h-full w-full" />
                      </span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-snug text-foreground">{p.title}</span>
                      <span className="mt-0.5 block text-[13px] leading-snug text-muted">{presetLine(agent.slug, p.title)}</span>
                      <span className="mt-1.5 inline-flex items-center gap-1 text-[12px] text-muted">
                        <Icon name="timer" className="h-3 w-3" />
                        {time}
                      </span>
                    </span>
                    <Icon
                      name="arrow-right"
                      className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground"
                    />
                  </LitButton>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {tab === "bench" ? (
          <div className={ownStage ? "lg:contents" : undefined}>
            {lens.benchHint || !lens.Bench ? (
              <p
                className={`mb-3 text-[13px] leading-snug text-muted ${ownStage ? "lg:col-start-1 lg:row-start-2 lg:mb-6 lg:mt-5" : ""}`}
              >
                {lens.benchHint ?? `${spec.title}. Choose a few options and we write the request for you.`}
              </p>
            ) : null}
            {lens.Bench ? (
              <lens.Bench busy={running} onRun={onStart} time={time} />
            ) : (
              <MakeItYours key={agent.slug} spec={spec} disabled={running} onStart={onStart} />
            )}
          </div>
        ) : null}

        {tab === "own" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) onStart(draft);
            }}
          >
            <label htmlFor="studio-free" className="sr-only">
              Ask {agent.name} anything
            </label>
            <TextArea
              id="studio-free"
              autoGrow
              rows={5}
              maxHeight={320}
              maxLength={MAX_TEXT}
              value={draft}
              placeholder={`Describe the job in your own words.`}
              className="!min-h-32 !text-[15px]"
              onChange={(e) => onDraft(e.target.value)}
              onKeyDown={(e) => {
                if (shouldSubmitOnEnter({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing })) {
                  e.preventDefault();
                  if (draft.trim()) onStart(draft);
                }
              }}
            />
            <div className="mt-1.5 min-h-5 text-right text-[12px] tabular-nums text-muted">
              {draft.length >= NEAR_LIMIT ? (
                <span className={draft.length >= MAX_TEXT ? "text-hue-amber" : undefined}>
                  {draft.length.toLocaleString("en-GB")} of {MAX_TEXT.toLocaleString("en-GB")} characters
                </span>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-muted">Not sure how to begin?</span>
              {ownStartsFor(agent.slug).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    onDraft(s);
                    document.getElementById("studio-free")?.focus();
                  }}
                  className="kit-t kit-focus kit-press min-h-9 rounded-full border border-hairline px-3 text-[13px] text-foreground hover:border-white/25 hover:bg-white/[0.05]"
                >
                  {s.trim()}…
                </button>
              ))}
            </div>
            <Button type="submit" size="lg" icon="play" disabled={!draft.trim()} className="mt-5 w-full sm:w-auto">
              Start
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
