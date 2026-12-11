"use client";

// The live steps strip: one card per real tool call, in the order they
// happened. A card appears when its tool_call frame arrives, shows the real
// elapsed time, and turns into a check when the tool_result frame lands.
// Hovering or focusing a card lights up the sources that step found (and the
// other way round, see source-cards.tsx).

import { useState } from "react";

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import type { Step } from "@/components/studio/use-studio-run";

import { stepDuration, stepIcon, stepLabel, stepSummary, statusWord } from "./step-view";
import type { LinkedHighlight } from "./use-linked-highlight";

function StatusGlyph({ step }: { step: Step }) {
  if (step.status === "running") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" className="kit-spin h-4 w-4 text-[var(--accent-soft)]" aria-hidden>
        <circle cx="12" cy="12" r="8.25" opacity="0.25" />
        <path d="M12 3.75a8.25 8.25 0 0 1 8.25 8.25" />
      </svg>
    );
  }
  if (step.status === "failed") return <Icon name="alert-triangle" className="h-4 w-4 text-hue-red" />;
  return <Icon name="check" className="h-4 w-4 text-hue-green" />;
}

export function StepsStrip({
  steps,
  link,
  nowMs,
}: {
  steps: Step[];
  link: LinkedHighlight;
  /** The run's own clock in ms, so a running step can show real elapsed time. */
  nowMs?: number;
}) {
  const [openId, setOpenId] = useState<number | null>(null);
  const tools = steps.filter((s) => s.kind === "tool");
  if (tools.length === 0) return null;
  const open = tools.find((s) => s.id === openId) ?? null;

  return (
    <section aria-label="Steps the agent took">
      <p className="mb-2 text-xs font-medium text-muted">
        Steps <span className="tabular-nums">({tools.length})</span>
      </p>
      <ol className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2" aria-live="polite" aria-relevant="additions text">
        {tools.map((s) => {
          const active = link.stepActive(s.id);
          const isOpen = openId === s.id;
          const duration = stepDuration(s, nowMs);
          const summary = s.status === "running" ? undefined : stepSummary(s);
          return (
            <li key={s.id} className="kit-slide-up min-w-0">
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`step-detail-${s.id}`}
                onClick={() => setOpenId(isOpen ? null : s.id)}
                onMouseEnter={() => link.hoverStep(s.id)}
                onMouseLeave={() => link.hoverStep(null)}
                onFocus={() => link.hoverStep(s.id)}
                onBlur={() => link.hoverStep(null)}
                className={cx(
                  "kit-t kit-focus kit-press flex min-h-12 w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left",
                  active
                    ? "border-accent bg-accent/10"
                    : s.status === "running"
                      ? "border-accent/40 bg-accent/5"
                      : s.status === "failed"
                        ? "border-hue-red/35 bg-hue-red/5"
                        : "border-hairline bg-surface-1 hover:border-white/20",
                )}
              >
                <span
                  className={cx(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                    s.status === "failed"
                      ? "border-hue-red/30 bg-hue-red/10 text-hue-red"
                      : "border-hairline bg-surface-2 text-muted",
                  )}
                >
                  <Icon name={stepIcon(s)} className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block break-words text-[13px] leading-snug text-foreground">
                    {stepLabel(s)}
                  </span>
                  {summary ? (
                    <span className="mt-0.5 line-clamp-1 block break-words text-xs text-muted">{summary}</span>
                  ) : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <StatusGlyph step={s} />
                  <span className="sr-only">{statusWord(s)}.</span>
                  {duration ? (
                    // A ticking time is not read out; the final time is.
                    <span aria-hidden={s.status === "running" || undefined} className="text-[11px] tabular-nums text-muted">
                      {duration}
                    </span>
                  ) : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {open ? (
        <div
          id={`step-detail-${open.id}`}
          role="region"
          aria-label={`Details of: ${stepLabel(open)}`}
          className="kit-fade-in mt-2 rounded-lg border border-hairline bg-surface-0 p-3"
        >
          <p className="text-xs font-medium text-muted">What it found</p>
          {open.preview ? (
            <pre className="mt-1.5 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-foreground/90">
              {open.preview}
            </pre>
          ) : (
            <p className="mt-1 text-sm text-muted">
              {open.status === "running"
                ? "Still working. The result shows here when it arrives."
                : "This step did not return any text."}
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Honest one-line notes, e.g. "the assistant switched to another model". */
export function NoticeLines({ steps }: { steps: Step[] }) {
  const notes = steps.filter((s) => s.kind === "notice" || s.kind === "guard");
  if (notes.length === 0) return null;
  return (
    <ul className="m-0 list-none space-y-1.5 p-0" aria-label="Notes about this answer">
      {notes.map((n) => (
        <li
          key={n.id}
          className="flex items-start gap-2 rounded-lg border border-hue-amber/30 bg-hue-amber/10 px-2.5 py-1.5 text-xs leading-snug text-warn-soft"
        >
          <Icon name="info" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{n.label}</span>
        </li>
      ))}
    </ul>
  );
}
