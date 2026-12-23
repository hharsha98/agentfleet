"use client";

import { useEffect, useRef } from "react";

import { Button, Drawer } from "@/components/kit";
import { MessageMarkdown } from "@/components/message-markdown";

import { RETRY_TARGET } from "./board-config";
import { HEALED_SENTENCE, agentLabel, plainDuration, plainLine, stepNo, taskBadge, taskStateText, wasHealed } from "./board-logic";
import { formatCost, plainTaskFailure, taskElapsedMs, type MissionTask } from "./helpers";
import { plainError } from "@/lib/plain-error";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-hairline pt-4 first:border-t-0 first:pt-0">
      <h3 className="mb-2 text-[13px] font-medium text-muted">{title}</h3>
      {children}
    </section>
  );
}

/** Everything about one step: what it was asked, what it did, its result, and the technical facts in a fold. */
export function StepDrawer({
  task,
  tasks,
  nowMs,
  readOnly,
  pending,
  onClose,
  onSwitch,
  onApprove,
  onRequeue,
}: {
  task: MissionTask | null;
  tasks: MissionTask[];
  nowMs: number;
  readOnly: boolean;
  pending: ReadonlySet<string>;
  onClose: () => void;
  onSwitch: (taskId: string) => void;
  onApprove: (taskId: string) => void;
  onRequeue: (taskId: string) => void;
}) {
  const topRef = useRef<HTMLDivElement>(null);
  const taskId = task?.id;
  // The drawer focuses a control inside its body, which can scroll a long result into view: start at the top.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const body = topRef.current?.parentElement;
      if (body) body.scrollTop = 0;
    });
    return () => cancelAnimationFrame(id);
  }, [taskId]);
  if (!task) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;
  const name = agentLabel(task.agent_slug, task.agent_name);
  const byOrdinal = new Map(tasks.map((t) => [t.ordinal, t]));
  const inputs = (task.depends_on ?? []).map((o) => byOrdinal.get(o)).filter((t): t is MissionTask => !!t);
  const lines = (task.live ?? [])
    .map((e) => plainLine(e.message, e.tool))
    .filter((l, i, all) => l && l !== all[i - 1]);
  const working = task.status === "in_progress";
  const took = plainDuration(taskElapsedMs(task, nowMs));
  const cost = formatCost(task.cost_usd);
  const badge = taskBadge(task);
  const canAgain = !readOnly && RETRY_TARGET[task.status] === "todo";
  const canApprove = !readOnly && task.status === "review";
  const models = [...new Set((task.heal_log ?? []).map((h) => h.model).filter(Boolean))];

  return (
    <Drawer
      open
      onClose={onClose}
      title={task.title}
      description={`Step ${stepNo(task.ordinal)} of ${tasks.filter((t) => t.status !== "superseded").length}, ${name}`}
      footer={
        // On a phone the round help button floats over the footer's right edge: keep clear of it.
        (canApprove || canAgain) ? <div className="max-sm:pr-14">{canApprove ? (
          <Button icon="check" loading={pending.has(task.id)} onClick={() => onApprove(task.id)}>
            Approve and continue
          </Button>
        ) : (
          <Button variant="secondary" icon="refresh" loading={pending.has(task.id)} onClick={() => onRequeue(task.id)}>
            Run this step again
          </Button>
        )}</div> : undefined
      }
    >
      <div ref={topRef} className="space-y-5">
        <p className="text-[15px] leading-snug text-foreground">
          {taskStateText(task, tasks, nowMs)}
          {badge ? <span className="ml-2 align-middle text-xs text-muted">({badge.text.toLowerCase()})</span> : null}
        </p>

        {task.description ? (
          <Section title="What it was asked">
            <p className="text-[15px] leading-relaxed text-foreground/90">{task.description}</p>
          </Section>
        ) : null}

        {task.status === "failed" ? (
          <Section title="What went wrong">
            <p className="text-[15px] leading-relaxed text-foreground/90">{plainTaskFailure(task.error)}</p>
          </Section>
        ) : null}

        {wasHealed(task) ? (
          <Section title="Fixed by itself">
            <p className="text-[15px] leading-relaxed text-foreground/90">{HEALED_SENTENCE}</p>
          </Section>
        ) : null}

        {lines.length > 0 ? (
          <Section title={working ? "What it is doing" : "What it did"}>
            <ol className="space-y-1.5 text-[14px] leading-snug text-muted">
              {lines.slice(working ? -6 : -8).map((l, i, all) => (
                <li key={`${i}-${l}`} className={working && i === all.length - 1 ? "text-foreground" : ""}>
                  {l}
                </li>
              ))}
            </ol>
          </Section>
        ) : null}

        {task.result?.trim() ? (
          <Section title="Its result">
            <div className="text-[15px] leading-relaxed">
              <MessageMarkdown text={task.result.trim()} />
            </div>
          </Section>
        ) : null}

        {took ? (
          <Section title="How long">
            <p className="text-[15px] text-foreground/90">{working ? `Working for ${took}` : took}</p>
          </Section>
        ) : null}

        {inputs.length > 0 ? (
          <Section title="What it used from earlier steps">
            <ul className="space-y-1">
              {inputs.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onSwitch(t.id)}
                    className="kit-t kit-focus min-h-10 w-full cursor-pointer rounded-lg px-2 text-left text-[15px] text-[var(--accent-soft)] hover:bg-white/[0.05]"
                  >
                    Step {stepNo(t.ordinal)}: {t.title}
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        <details className="group border-t border-hairline pt-4">
          <summary className="kit-focus min-h-10 cursor-pointer list-none text-[13px] font-medium text-muted hover:text-foreground">
            Technical details
          </summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px] tabular-nums">
            <dt className="text-muted">Tries</dt>
            <dd>{task.attempts}</dd>
            <dt className="text-muted">Tokens sent</dt>
            <dd>{task.tokens_in.toLocaleString("en-US")}</dd>
            <dt className="text-muted">Tokens received</dt>
            <dd>{task.tokens_out.toLocaleString("en-US")}</dd>
            {task.latency_ms != null ? (
              <>
                <dt className="text-muted">Model time</dt>
                <dd>{plainDuration(task.latency_ms)}</dd>
              </>
            ) : null}
            <dt className="text-muted">Cost</dt>
            <dd>{cost ?? "free"}</dd>
            {models.length > 0 ? (
              <>
                <dt className="text-muted">Models</dt>
                <dd className="break-words">{models.join(", ")}</dd>
              </>
            ) : null}
          </dl>
          {(task.heal_log ?? []).length > 0 ? (
            <ul className="mt-3 space-y-2 text-[12px] leading-relaxed text-muted">
              {task.heal_log.map((h) => (
                <li key={h.attempt}>
                  Try {h.attempt}, {h.resolved ? "fixed" : "not fixed"}: {plainError(h.error)}
                </li>
              ))}
            </ul>
          ) : null}
        </details>
      </div>
    </Drawer>
  );
}
