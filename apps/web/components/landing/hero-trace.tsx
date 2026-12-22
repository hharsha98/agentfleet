"use client";

import { useEffect, useRef, useState } from "react";

import recording from "@/public/recorded/studio/deep-research.json";

import { Icon } from "./icons";
import { buildStudioTrace, type StudioRecording } from "./recording-rows";

// A real agent run, captured from the live app (public/recorded/studio).
// Tool calls, their timings, the answer start and the token counts all come
// from that file via buildStudioTrace. The replay below is only a faster
// animation of it, and the card says so.
const TRACE = buildStudioTrace(recording as unknown as StudioRecording);

// Rows to reveal one by one: every trace row, then the "done" footer.
const STEP_COUNT = TRACE.rows.length + 1;
const STEP_MS = 700;
const PAUSE_MS = 2200;

export function HeroTrace() {
  const [visible, setVisible] = useState(STEP_COUNT);
  const [animated, setAnimated] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Plays only while somebody can see it: it rests off screen and in hidden tabs.
  useEffect(() => {
    const card = cardRef.current;
    // `visible` starts at STEP_COUNT, so visitors who prefer less motion see the finished run.
    if (!card || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let step = 0;
    let onScreen = false;

    function tick() {
      if (step > STEP_COUNT) {
        step = 0;
        timer = setTimeout(tick, PAUSE_MS);
        return;
      }
      setVisible(step);
      step += 1;
      timer = setTimeout(tick, STEP_MS);
    }

    function sync() {
      const play = onScreen && !document.hidden;
      if (play && timer === null) {
        setAnimated(true);
        tick();
      } else if (!play && timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    }

    const seen = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      sync();
    });
    seen.observe(card);
    document.addEventListener("visibilitychange", sync);
    return () => {
      seen.disconnect();
      document.removeEventListener("visibilitychange", sync);
      if (timer !== null) clearTimeout(timer);
    };
  }, []);

  const rows = animated ? TRACE.rows.slice(0, visible) : TRACE.rows;
  const showDone = !animated || visible >= STEP_COUNT;
  const isStreaming = animated && visible > 0 && visible < STEP_COUNT;

  return (
    <div ref={cardRef} className="relative w-full">
      <div className="relative w-full rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-hairline pb-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="font-medium text-foreground/80">Recorded run</span>
            {TRACE.dateLabel ? <span>{TRACE.dateLabel}</span> : null}
            {TRACE.tookLabel ? (
              <span className="tabular-nums">took {TRACE.tookLabel}</span>
            ) : null}
          </div>
          {TRACE.modelLabel ? (
            <span
              className={`font-mono text-xs text-muted ${isStreaming ? "animate-pulse-soft" : ""}`}
            >
              {TRACE.modelLabel}
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 pt-3">
          <p className="line-clamp-2 text-xs text-muted">
            <span className="text-[color-mix(in_oklab,var(--accent)_55%,white)]">Prompt</span> {TRACE.prompt}
          </p>

          {rows.map((row, i) => {
            const isLast = i === rows.length - 1;
            const inProgress = animated && isLast && visible < STEP_COUNT;

            if (row.kind === "tool") {
              return (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-md border border-hairline bg-surface-2 px-3 py-2"
                >
                  <span className="truncate text-sm text-foreground/90">
                    {row.label}
                  </span>
                  {inProgress ? (
                    <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-accent/25 border-t-accent" />
                  ) : (
                    <span className="flex shrink-0 items-center gap-2 text-xs tabular-nums text-muted">
                      <Icon name="check" className="h-3.5 w-3.5 text-[color-mix(in_oklab,var(--accent)_55%,white)]" />
                      {row.durationLabel}
                    </span>
                  )}
                </div>
              );
            }

            return (
              <div
                key={i}
                className="rounded-md border border-hairline bg-surface-2 px-3 py-2 text-sm leading-relaxed text-foreground/80"
              >
                <span className="mb-1 block text-xs font-medium text-muted">
                  Answer, first lines
                </span>
                {row.lines.map((line, j) => {
                  const isLastLine = j === row.lines.length - 1;
                  return (
                    <p key={j}>
                      {line}
                      {isLastLine && inProgress ? (
                        <span
                          aria-hidden
                          className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-blink-caret bg-accent align-middle"
                        />
                      ) : null}
                    </p>
                  );
                })}
              </div>
            );
          })}

          {showDone ? (
            <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-hairline pt-3 text-xs tabular-nums text-muted">
              <span className="flex items-center gap-1.5 text-[color-mix(in_oklab,var(--accent)_55%,white)]">
                <Icon name="check" className="h-3.5 w-3.5" />
                Done
              </span>
              <span className="flex flex-wrap gap-x-3">
                {TRACE.tokensLabel ? <span>{TRACE.tokensLabel}</span> : null}
                {TRACE.costLabel ? <span>{TRACE.costLabel}</span> : null}
              </span>
            </div>
          ) : null}

          {animated && TRACE.tookLabel ? (
            <p className="text-xs text-muted">
              Shown faster than real time. The real run took {TRACE.tookLabel}.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
