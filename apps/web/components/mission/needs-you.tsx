"use client";

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";

import { agentLabel, needsYou, stepNo, stepPromise } from "./board-logic";
import { plainTaskFailure, type MissionTask } from "./helpers";

/**
 * The one thing that asks for the visitor: a step that waits for approval or
 * one that failed. It says what the step is about, shows what it will build
 * on in readable form, and has the one button that moves things on.
 */
export function NeedsYou({
  tasks,
  readOnly,
  pending,
  onApprove,
  onRetry,
  onOpen,
}: {
  tasks: MissionTask[];
  readOnly: boolean;
  pending: ReadonlySet<string>;
  onApprove: (taskId: string) => void;
  onRetry: (taskId: string) => void;
  onOpen: (taskId: string) => void;
}) {
  const items = needsYou(tasks);
  if (items.length === 0) return null;
  const byOrdinal = new Map(tasks.map((t) => [t.ordinal, t]));
  return (
    <div className="space-y-3">
      {items.map(({ kind, task }) => {
        const approve = kind === "approve";
        const name = agentLabel(task.agent_slug, task.agent_name);
        const inputs = (task.depends_on ?? [])
          .map((o) => byOrdinal.get(o))
          .filter((t): t is MissionTask => !!t && !!t.result?.trim());
        const accent = approve ? "var(--hue-amber)" : "var(--hue-red)";
        return (
          <section
            key={task.id}
            aria-label={approve ? "Waiting for your OK" : "A step failed"}
            className="room-rise rounded-2xl border p-5 sm:p-6"
            style={{
              borderColor: `color-mix(in oklab, ${accent} 55%, transparent)`,
              background: `linear-gradient(180deg, color-mix(in oklab, ${accent} 14%, #17171d), color-mix(in oklab, ${accent} 5%, #131319))`,
              boxShadow: `0 0 40px -18px ${accent}`,
            }}
          >
            <div className="flex flex-wrap items-start gap-4">
              <AgentGlyph slug={task.agent_slug} name={name} size="md" />
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-sm font-medium" style={{ color: `color-mix(in oklab, ${accent} 60%, white)` }}>
                  {approve ? `Step ${stepNo(task.ordinal)} is waiting for your OK` : `Step ${stepNo(task.ordinal)} could not finish`}
                </p>
                <h3 className="mt-1 text-lg font-medium leading-snug text-foreground">{task.title}</h3>
                {approve ? (
                  <p className="mt-2 max-w-[70ch] text-[15px] leading-relaxed text-muted">
                    {name} will {stepPromise(task.description).replace(/([^.])$/, "$1.")} Nothing moves until you say go.
                  </p>
                ) : (
                  <p className="mt-2 max-w-[70ch] text-[15px] leading-relaxed text-foreground/90">
                    {plainTaskFailure(task.error)} You can try this step again.
                  </p>
                )}
                {approve && inputs.length > 0 ? (
                  <details className="group mt-3">
                    <summary className="kit-focus inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg text-[13px] text-muted hover:text-foreground">
                      <Icon name="chevron-down" className="h-4 w-4 group-open:rotate-180" />
                      See what it will build on
                    </summary>
                    <div className="mt-2 max-w-[70ch] space-y-3 border-l border-white/15 pl-4 text-[14px] leading-relaxed">
                      {inputs.map((t) => (
                        <div key={t.id}>
                          <p className="mb-1 text-xs text-muted">From step {stepNo(t.ordinal)}: {t.title}</p>
                          <MessageMarkdown text={t.result.trim().slice(0, 1500)} />
                        </div>
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
              <div className="flex w-full shrink-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                {readOnly ? (
                  <span className="text-[13px] text-muted">This is a recording. It carries on by itself.</span>
                ) : approve ? (
                  <Button size="lg" icon="check" loading={pending.has(task.id)} onClick={() => onApprove(task.id)}>
                    Approve and continue
                  </Button>
                ) : (
                  <Button size="lg" variant="secondary" icon="refresh" loading={pending.has(task.id)} onClick={() => onRetry(task.id)}>
                    Try this step again
                  </Button>
                )}
                <Button variant="ghost" onClick={() => onOpen(task.id)}>
                  Details
                </Button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
