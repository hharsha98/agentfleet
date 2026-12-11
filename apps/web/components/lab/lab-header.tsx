"use client";

import { Icon } from "@/components/landing/icons";
import { PageHeader } from "@/components/page-header";

import { PHASE_STEPS, phaseStep } from "./lab-logic";

const STEP_COPY = [
  "Triage, Writer and Reviewer answer customer emails.",
  "The Evaluator scores every reply against a fixed rubric.",
  "The Coach reads only the training mistakes and rewrites the playbook.",
  "The new playbook is re-tested on held-out emails. You choose what ships.",
] as const;

/**
 * Page header plus a compact "How it works" strip. While a cycle runs the
 * step that matches the current phase is lit; when idle, nothing is lit.
 */
export function LabHeader({
  phase,
  running,
}: {
  phase: string | null;
  running: boolean;
}) {
  const current = running ? phaseStep(phase) : -1;
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        icon={<Icon name="trending-up" />}
        hue="green"
        title="Self-Improving Lab"
        description="A team of AI agents answers customer emails, an Evaluator scores them, and a Coach rewrites the team's playbook. You decide whether the new playbook ships."
      />
      <ol
        aria-label="How it works"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
      >
        {PHASE_STEPS.map((label, i) => {
          const active = current === i;
          const done = running && current > i;
          return (
            <li
              key={label}
              aria-current={active ? "step" : undefined}
              className={`flex items-start gap-3 rounded-lg border p-3 transition-colors duration-300 ${
                active ? "border-accent/50 bg-accent/10" : "border-hairline bg-surface-1"
              }`}
            >
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] tabular-nums ${
                  active
                    ? "border-accent bg-accent text-white"
                    : done
                      ? "border-hue-green/40 text-hue-green"
                      : "border-hairline text-muted"
                }`}
              >
                {done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{label}</span>
                <span className="mt-0.5 block text-xs text-muted">{STEP_COPY[i]}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
