"use client";

import { Icon } from "@/components/landing/icons";

import { cx, stepSummary } from "./kit-logic";

export type StepperProps = {
  /** Step names in order. */
  steps: string[];
  /** The current step, counting from 0. */
  current: number;
  className?: string;
};

export function Stepper({ steps, current, className }: StepperProps) {
  return (
    <nav aria-label="Progress" className={className}>
      {/* Phones: one short line, so nothing scrolls sideways. */}
      <p className="text-sm tabular-nums text-foreground sm:hidden" aria-live="polite">
        {stepSummary(current, steps)}
      </p>
      <ol className="hidden items-center sm:flex">
        {steps.map((label, i) => {
          const state = i < current ? "done" : i === current ? "current" : "upcoming";
          return (
            <li
              key={label}
              aria-current={state === "current" ? "step" : undefined}
              className={cx("flex items-center", i < steps.length - 1 && "flex-1")}
            >
              <span className="flex items-center gap-2.5">
                <span
                  className={cx(
                    "kit-t flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                    state === "done" && "border-accent bg-accent text-white",
                    state === "current" && "border-accent bg-accent/15 text-foreground",
                    state === "upcoming" && "border-hairline bg-surface-1 text-muted",
                  )}
                >
                  {state === "done" ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span
                  className={cx(
                    "whitespace-nowrap text-sm",
                    state === "upcoming" ? "text-muted" : "text-foreground",
                    state === "current" && "font-medium",
                  )}
                >
                  {label}
                  <span className="sr-only">
                    {state === "done" ? " (done)" : state === "current" ? " (current step)" : " (upcoming)"}
                  </span>
                </span>
              </span>
              {i < steps.length - 1 ? (
                <span
                  aria-hidden
                  className={cx("mx-3 h-px min-w-6 flex-1", i < current ? "bg-accent" : "bg-white/15")}
                />
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
