"use client";

// One side of the duel: who it is, a real clock while it works, and the answer
// as formatted text. A lane that fails says so kindly and can be tried again.

import { Button, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { HUE_CLASS } from "@/lib/rooms";

import { clockText, isLongAnswer, laneElapsedMs, modelFace, type Lane } from "./duel-logic";

export function DuelLane({
  side,
  lane,
  model,
  hidden,
  now,
  first,
  expanded,
  otherOk,
  onRetry,
}: {
  side: "a" | "b";
  lane: Lane;
  model: string;
  /** Blind test: the name stays hidden. */
  hidden: boolean;
  now: number;
  first: boolean;
  expanded: boolean;
  /** The other side answered, so we can say it is not affected. */
  otherOk: boolean;
  onRetry: () => void;
}) {
  const hue = side === "a" ? "blue" : "violet";
  const face = modelFace(model);
  const elapsed = laneElapsedMs(lane, now);
  const title = hidden ? `Model ${side.toUpperCase()}` : face.name;

  return (
    <section
      aria-label={`${side === "a" ? "First" : "Second"} answer: ${title}`}
      className={`room-panel flex min-h-[260px] flex-col overflow-hidden ${HUE_CLASS[hue]}`}
      data-lane={side}
      data-status={lane.status}
    >
      <header className="flex flex-wrap items-center gap-3 border-b border-hairline px-4 py-3.5 sm:px-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[color-mix(in_oklab,var(--room)_50%,transparent)] bg-[color-mix(in_oklab,var(--room)_16%,transparent)] font-display text-[20px] leading-none text-foreground">
          {side.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-medium text-foreground">{title}</h3>
          <p className="truncate text-xs text-muted">{hidden ? "Revealed after you vote" : `From ${face.provider}`}</p>
        </div>
        <div className="shrink-0 text-right" aria-live="polite">
          {lane.status === "running" ? (
            <p className="text-sm tabular-nums text-foreground">
              <span className="sr-only">Working for </span>
              {clockText(elapsed)}
            </p>
          ) : lane.status === "done" ? (
            first ? (
              <p className="inline-flex items-center gap-1.5 rounded-full border border-hue-green/45 bg-hue-green/10 px-2.5 py-1 text-xs text-ok-soft">
                <Icon name="timer" className="h-3.5 w-3.5" />
                Finished first, {(elapsed / 1000).toFixed(1)} seconds
              </p>
            ) : (
              <p className="text-sm tabular-nums text-muted">{(elapsed / 1000).toFixed(1)} seconds</p>
            )
          ) : lane.status === "error" ? (
            <p className="text-xs text-danger-soft">Could not answer</p>
          ) : null}
        </div>
      </header>

      <div className="flex-1 px-4 py-4 sm:px-5">
        {lane.status === "idle" ? (
          <div className="flex h-full min-h-[150px] flex-col items-center justify-center text-center">
            <span className="room-ink">
              <Icon name="chat" className="h-6 w-6" />
            </span>
            <p className="mt-3 max-w-[30ch] text-sm text-muted">The answer shows up here, word for word, the moment this model is done.</p>
          </div>
        ) : lane.status === "running" ? (
          <div aria-busy="true" role="status" className="space-y-3 pt-1">
            <p className="text-sm text-muted">Thinking. The clock is real.</p>
            <Skeleton className="h-3.5 w-[92%] rounded" />
            <Skeleton className="h-3.5 w-[78%] rounded" />
            <Skeleton className="h-3.5 w-[85%] rounded" />
          </div>
        ) : lane.status === "error" ? (
          <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
            <p className="flex items-start gap-2 text-sm">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
              <span>
                {title} could not answer this time. {lane.error}
              </span>
            </p>
            {otherOk ? <p className="mt-2 text-[13px] text-muted">The other side is not affected.</p> : null}
            <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
              Try again
            </Button>
          </div>
        ) : lane.output.trim() ? (
          <div
            className={`text-[15px] leading-relaxed text-foreground/95 ${
              expanded || !isLongAnswer(lane.output) ? "" : "max-h-[19rem] overflow-hidden [mask-image:linear-gradient(to_bottom,#000_82%,transparent)]"
            }`}
          >
            <MessageMarkdown text={lane.output} idPrefix={`lane-${side}`} />
          </div>
        ) : (
          <p className="text-sm italic text-muted">This model sent back an empty answer.</p>
        )}
      </div>
    </section>
  );
}
