"use client";

// The right side of the workshop: the agent being built, live. Its picture and
// colour follow the name, its tools fly in as you switch them on, and a small
// business card says what it does, how it talks and what it can use.

import { slugify } from "@/components/builder/builder-logic";
import { HUE_CLASS } from "@/lib/rooms";

import { toolWordsFor } from "./agent-copy";
import { hueOf } from "./agent-orb";
import { AgentStage } from "./agent-stage";
import { STEPS, toneWord, type Draft, type Readiness } from "./workshop-logic";
import { Icon } from "@/components/landing/icons";

export function WorkshopPreview({
  draft,
  ready,
  justAttached,
  stageHeight = "clamp(260px, 26vw, 320px)",
  address,
}: {
  draft: Draft;
  ready: Readiness;
  justAttached: string | null;
  stageHeight?: string;
  /** The saved short address, once the agent exists. */
  address: string | null;
}) {
  const name = draft.name.trim();
  const slug = address ?? (slugify(name) || "your-new-agent");
  const shownName = name || "Your new agent";
  const tools = draft.tools.map((t) => toolWordsFor(t).label);
  const summary = draft.job.trim() ? draft.job.trim() : "Give it a job and it comes to life.";

  return (
    <div className={`${HUE_CLASS[hueOf(slug)]} min-w-0`}>
      <AgentStage
        slug={slug}
        name={shownName}
        summary={summary.length > 90 ? `${summary.slice(0, 87).trimEnd()}...` : summary}
        tools={draft.tools}
        mcp={draft.mcp.filter((s) => s.name.trim() || s.url.trim())}
        height={stageHeight}
        justAttached={justAttached}
        emptyCaption="No tools yet. Switch one on in step 3 and watch it join."
      />

      <div className="mt-5 px-1">
        <h3 className={`font-display text-[32px] font-normal leading-none sm:text-[36px] ${name ? "text-foreground" : "text-muted"}`}>
          {shownName}
        </h3>
        <dl className="mt-4 space-y-2.5 text-sm leading-snug">
          <div className="flex gap-3">
            <dt className="w-16 shrink-0 text-muted">Does</dt>
            <dd className="min-w-0 text-foreground">{draft.job.trim() || <span className="text-muted">Not set yet</span>}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-16 shrink-0 text-muted">Talks</dt>
            <dd className="min-w-0 text-foreground">{toneWord(draft)}</dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-16 shrink-0 text-muted">Can use</dt>
            <dd className="min-w-0 text-foreground">
              {tools.length > 0 ? tools.join(", ") : <span className="text-muted">Nothing yet, it answers from what it knows</span>}
            </dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-16 shrink-0 text-muted">Address</dt>
            <dd className="min-w-0 break-all font-mono text-xs text-muted">/agents/{slug}</dd>
          </div>
        </dl>

        <div className="mt-5 border-t border-hairline pt-4" aria-live="polite">
          <ol className="flex items-center gap-1.5" aria-label="Progress">
            {STEPS.map((s) => (
              <li key={s.id} className="flex items-center gap-1.5" title={s.label}>
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[#0b0b10] ${
                    ready.done[s.id] ? "bg-[var(--room)]" : "border border-white/20"
                  }`}
                >
                  {ready.done[s.id] ? <Icon name="check" className="h-3 w-3" /> : null}
                </span>
                <span className="sr-only">{s.label}{ready.done[s.id] ? ", done" : ""}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2.5 text-sm text-foreground">{ready.line}</p>
        </div>
      </div>
    </div>
  );
}
