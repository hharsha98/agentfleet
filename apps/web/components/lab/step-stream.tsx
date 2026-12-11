"use client";

import { useEffect, useRef, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { Icon } from "@/components/landing/icons";

import { formatElapsed } from "./lab-logic";
import { agentChipClass } from "./lab-ui";
import type { LabEvent } from "./types";

const KIND_STYLE: Record<string, { row: string; tag: string | null; tagClass: string }> = {
  guard: {
    row: "border-l-2 border-l-hue-amber/60 bg-hue-amber/5",
    tag: "guard",
    tagClass: "text-hue-amber",
  },
  budget: {
    row: "border-l-2 border-l-hue-cyan/60 bg-hue-cyan/5",
    tag: "budget",
    tagClass: "text-hue-cyan",
  },
  retry: {
    row: "border-l-2 border-l-hue-amber/40",
    tag: "retry",
    tagClass: "text-hue-amber",
  },
  error: {
    row: "border-l-2 border-l-hue-red/70 bg-hue-red/5",
    tag: "error",
    tagClass: "text-hue-red",
  },
};

const NEAR_BOTTOM_PX = 48;

/**
 * Live step stream: newest event last, real elapsed time on every line.
 * Follows the newest line unless the viewer scrolled up to read.
 */
export function StepStream({
  events,
  running,
  note,
}: {
  events: LabEvent[];
  running: boolean;
  note?: string | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [away, setAway] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    stick.current = near;
    setAway(!near);
  };

  const jump = () => {
    const el = box.current;
    if (!el) return;
    stick.current = true;
    setAway(false);
    el.scrollTo({ top: el.scrollHeight });
  };

  return (
    <Panel
      title="Live steps"
      description="Every step the agents take, with the real time it took."
      hue="green"
      action={
        running ? (
          <span className="flex items-center gap-1.5 text-xs text-hue-green">
            <span aria-hidden className="h-2 w-2 animate-pulse-soft rounded-full bg-hue-green" />
            Live
          </span>
        ) : null
      }
    >
      <div className="relative">
        <div
          ref={box}
          onScroll={onScroll}
          role="log"
          aria-label="Lab steps"
          className="h-72 overflow-y-auto rounded-lg border border-hairline bg-black/20 lg:h-96"
        >
          {events.length === 0 ? (
            <p className="p-4 text-sm text-muted">
              {note ?? "Nothing yet. Steps appear here, one by one, as the agents work."}
            </p>
          ) : (
            <ol className="divide-y divide-hairline">
              {events.map((ev) => {
                const style = KIND_STYLE[ev.kind];
                return (
                  <li
                    key={ev.i}
                    className={`animate-rise-in flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-start sm:gap-3 ${style?.row ?? ""}`}
                  >
                    <div className="flex shrink-0 items-center gap-2 sm:w-52">
                      <span className="w-14 shrink-0 text-[11px] tabular-nums text-muted">
                        {formatElapsed(ev.elapsed_ms)}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${agentChipClass(ev.agent)}`}
                      >
                        {ev.agent}
                      </span>
                      <span className="text-xs text-muted">
                        {ev.phase}
                      </span>
                    </div>
                    <p className="min-w-0 flex-1 text-sm leading-snug text-foreground/90">
                      {style?.tag ? (
                        <span
                          className={`mr-1.5 text-xs font-medium ${style.tagClass}`}
                        >
                          {style.tag}
                        </span>
                      ) : null}
                      {ev.case_id ? (
                        <span className="mr-1.5 rounded border border-hairline px-1 font-mono text-xs text-muted">
                          {ev.case_id}
                        </span>
                      ) : null}
                      {ev.message}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
        {away ? (
          <button
            type="button"
            onClick={jump}
            className="absolute bottom-3 right-3 inline-flex min-h-10 cursor-pointer items-center rounded-full border border-accent/50 bg-surface-3 px-3 text-xs font-medium text-foreground shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Jump to latest
            <Icon name="chevron-down" className="ml-1 h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </Panel>
  );
}
