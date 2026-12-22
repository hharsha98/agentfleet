"use client";

// The right pane's top: the live stage. The agent sits in the middle with its
// real tools around it. Before a run it explains itself (hover a tool) and
// shows what you will get. While it works, the tools light up one after the
// other as their steps really happen, sources pop out beside them, and the
// story below tells it in plain sentences. When it is done the stage folds to
// one slim strip; "Show how it worked" opens it again.

import { useState, type ReactNode } from "react";

import { Button, Segmented } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { RecordedTag, Stage, Story } from "@/components/room";
import type { LinkedHighlight } from "@/components/results/use-linked-highlight";
import { getsFor, type Skill } from "@/lib/studio-copy";

import type { Recording, RunState } from "./run-state";
import { buildStage, chipUrlFor, stepChips, spokenDuration, storyItems, summaryLine, type ToolInfo } from "./stage-model";

const STAGE_HEIGHT = "clamp(300px, 34vw, 390px)";

export function LiveStage({
  agent,
  tools,
  skills,
  run,
  link,
  recording,
  replaySpeed,
  onReplaySpeed,
  onWatch,
  excerpt,
  compact,
  afterStage,
}: {
  agent: { slug: string; name: string };
  tools: ToolInfo[];
  skills: Skill[];
  run: RunState;
  link: LinkedHighlight;
  recording: Recording | null;
  replaySpeed: 1 | 3;
  onReplaySpeed: (s: 1 | 3) => void;
  onWatch: () => void;
  /** The opening of a recorded answer, shown as the sample result. */
  excerpt: string | null;
  /** Phones: fewer source chips around each tool. */
  compact: boolean;
  /** Sits right under the stage, before the story (the error panel). */
  afterStage?: ReactNode;
}) {
  const [pinned, setPinned] = useState<string | null>(null);
  const [showHow, setShowHow] = useState(false);

  const idle = run.status === "idle";
  const running = run.status === "running";
  const folded = (run.status === "done" || run.status === "stopped") && !showHow;
  const hasTools = tools.length > 0;

  const idleCaption = hasTools
    ? "Point at a tool to see what it does. Press start to watch."
    : "Point at a skill to see what it does. Press start and watch it work.";
  const model = buildStage({
    agent,
    tools,
    skills,
    run,
    idleCaption,
    chipsPerTool: 3,
    maxChips: 8,
    compact,
  });

  // A source card under the stage points at its chip while it is hovered.
  const hovered = model.nodes.find((n) => {
    if (!n.id.startsWith("src:")) return false;
    const url = chipUrlFor(run, tools, n.id);
    return url !== null && link.sourceActive(url);
  });
  const selectedId = hovered?.id ?? pinned;
  const chipRow = compact
    ? run.steps.flatMap(stepChips).filter((c, i, all) => all.findIndex((o) => o.key === c.key) === i).slice(0, 8)
    : [];

  function press(id: string) {
    const url = id.startsWith("src:") ? chipUrlFor(run, tools, id) : null;
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    setPinned((p) => (p === id ? null : id));
  }

  const stats = [
    run.mode === "replay" && recording ? (
      <RecordedTag key="rec" capturedAt={recording.captured_at} durationMs={recording.real_duration_ms} />
    ) : null,
    run.mode === "history" ? (
      <span key="saved" className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs leading-none text-muted">
        <Icon name="history" className="h-3.5 w-3.5 room-ink" />
        Saved run, read-only
      </span>
    ) : null,
    run.mode === "replay" && replaySpeed === 3 ? (
      <span key="speed" className="text-xs text-muted">
        Replayed at 3 times the speed
      </span>
    ) : null,
  ].filter(Boolean);

  return (
    <div data-tour="stage">
      {folded ? (
        <div className="room-panel flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hue-green/40 bg-hue-green/10 text-hue-green"
            >
              <Icon name={run.status === "done" ? "check" : "square"} className="h-4 w-4" />
            </span>
            <p className="min-w-0 text-[15px] leading-snug text-foreground">{summaryLine(run)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {stats}
            <Button variant="ghost" size="sm" iconRight="chevron-down" aria-expanded={false} onClick={() => setShowHow(true)}>
              Show how it worked
            </Button>
          </div>
        </div>
      ) : (
        <>
          <Stage
            ariaLabel={`${agent.name} and what it can use`}
            nodes={model.nodes}
            links={model.links}
            caption={model.caption}
            height={STAGE_HEIGHT}
            rings={compact ? 1 : 2}
            selectedId={selectedId}
            onSelect={press}
            footer={
              (run.status === "done" || run.status === "stopped") && showHow ? (
                <Button variant="ghost" size="sm" iconRight="chevron-down" aria-expanded onClick={() => setShowHow(false)} className="[&_svg]:rotate-180">
                  Hide
                </Button>
              ) : null
            }
          />

          {afterStage ? <div className="mt-6">{afterStage}</div> : null}

          {compact && chipRow.length > 0 ? (
            <ul className="mt-3 flex list-none flex-wrap gap-2 p-0" aria-label="Sources it found">
              {chipRow.map((c) => (
                <li key={c.key}>
                  {c.url ? (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="kit-focus inline-flex min-h-10 items-center gap-1.5 rounded-full border border-hue-green/30 bg-hue-green/10 px-3 text-[13px] text-foreground">
                      <Icon name={c.icon} className="h-3.5 w-3.5" />
                      {c.label}
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  ) : (
                    <span className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-hue-green/30 bg-hue-green/10 px-3 text-[13px] text-foreground">
                      <Icon name={c.icon} className="h-3.5 w-3.5" />
                      {c.label}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          {stats.length > 0 ? <div className="mt-3 flex flex-wrap items-center gap-3">{stats}</div> : null}

          {!idle && run.steps.length > 0 ? (
            <div className="mt-8">
              <h2 className="mb-3 text-base font-medium text-foreground">
                {running ? "What it is doing" : "How it worked"}
              </h2>
              <div aria-live="polite">
                <Story items={storyItems(run, agent.slug)} ariaLabel={`What ${agent.name} did`} max={7} />
              </div>
            </div>
          ) : null}
          {run.status === "done" && run.steps.length === 0 ? (
            <p className="mt-6 text-sm text-muted">
              {run.mode === "history" ? "This run did not use any tools." : "It answered directly, without using any tools."}
            </p>
          ) : null}
        </>
      )}

      {idle ? (
        <section aria-labelledby="studio-get" className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="studio-get" className="text-xl font-medium tracking-tight text-foreground">
              What you will get
            </h2>
            {recording ? (
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  ariaLabel="Replay speed"
                  value={String(replaySpeed)}
                  onChange={(v) => onReplaySpeed(v === "3" ? 3 : 1)}
                  options={[
                    { value: "1", label: "Real time" },
                    { value: "3", label: "3 times faster" },
                  ]}
                />
                <Button variant="secondary" icon="history" onClick={onWatch}>
                  Watch a real run
                </Button>
              </div>
            ) : null}
          </div>
          {recording ? (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <RecordedTag capturedAt={recording.captured_at} durationMs={recording.real_duration_ms} />
              {recording.real_duration_ms ? `It took ${spokenDuration(recording.real_duration_ms)} for real.` : "A real run, saved earlier."}
            </p>
          ) : null}

          <div className="room-panel mt-4 p-5 sm:p-6">
            {excerpt ? (
              <>
                <p className="text-[13px] text-muted">The start of that run&apos;s answer</p>
                <p className="mt-2 max-w-[70ch] text-[15px] leading-relaxed text-foreground/95">{excerpt}</p>
              </>
            ) : (
              <>
                <p className="text-[13px] text-muted">Every answer comes with</p>
                <ul className="mt-3 grid list-none gap-3 p-0 sm:grid-cols-3">
                  {getsFor(agent.slug).map((g) => (
                    <li key={g} className="flex items-start gap-2.5 text-[15px] leading-snug text-foreground">
                      <span aria-hidden className="room-ink mt-0.5 h-4 w-4 shrink-0">
                        <Icon name="check" className="block h-full w-full" />
                      </span>
                      {g}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
