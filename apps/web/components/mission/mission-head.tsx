"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { goalSentence } from "./board-logic";
import Link from "next/link";

import { Button } from "@/components/kit";

import type { MissionRun } from "./helpers";

/** While a mission is open the big header shrinks to its own short title, so the board is in view. */
export function MissionHead({ run }: { run: MissionRun | null }) {
  const [full, setFull] = useState(false);
  // A run made by a workflow has the goal "Workflow: <name>"; the prefix is noise on the page itself.
  const fromWorkflow = !!run && (!!run.workflow_id || run.goal.startsWith("Workflow: "));
  const goal = run && fromWorkflow ? run.goal.replace(/^Workflow:\s+/, "") : (run?.goal ?? "");
  const title = run ? goalSentence(goal) : "Opening the mission";
  const h1 = useRef<HTMLHeadingElement>(null);
  const [cut, setCut] = useState(false);
  // Is something really hidden: the title cut by CSS, or more text after its first sentence?
  useLayoutEffect(() => {
    const el = h1.current;
    if (!el) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 10);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [title, full]);
  const more = !!run && goal.replace(/\s+/g, " ").trim().length > title.length + 1;
  const long = more || cut || full;
  return (
    <header className="room-rise mb-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1
          ref={h1}
          title={goal}
          className={`min-w-0 font-display text-[30px] font-normal leading-[1.1] tracking-[-0.015em] text-foreground sm:text-[36px] ${full ? "" : "line-clamp-2 break-words"}`}
        >
          {title}
        </h1>
        {long ? (
          <button
            type="button"
            aria-expanded={full}
            onClick={() => setFull((v) => !v)}
            className="kit-focus min-h-10 cursor-pointer rounded-lg text-[13px] text-muted underline underline-offset-4 hover:text-foreground"
          >
            {full ? "Hide the full goal" : "Show the full goal"}
          </button>
        ) : null}
      </div>
      {full ? <p className="max-w-[70ch] break-words text-[15px] leading-relaxed text-muted">{goal}</p> : null}
      {run && fromWorkflow ? (
        <p className="mt-1 text-[14px] text-muted">
          This run came from your workflow.
          {run.workflow_id ? (
            <>
              {" "}
              <Link href={`/workflows/${encodeURIComponent(run.workflow_id)}`} className="kit-focus rounded text-foreground underline underline-offset-4 hover:text-foreground/80">
                Open the workflow
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </header>
  );
}

/** A launch that failed from somewhere other than the composer (Run again, Try again). */
export function LaunchErrorBar({ message, busy, onRetry, onDismiss }: { message: string; busy: boolean; onRetry: () => void; onDismiss: () => void }) {
  return (
    <p role="alert" className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-hue-red/35 bg-hue-red/[0.06] px-4 py-3 text-sm text-foreground/90">
      <span className="min-w-0 flex-1 basis-56">{message}</span>
      <Button size="sm" variant="secondary" icon="refresh" loading={busy} onClick={onRetry}>Try again</Button>
      <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
    </p>
  );
}
