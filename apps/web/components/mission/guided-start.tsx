"use client";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, StatusPill } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { agentDisplayName } from "@/components/workflow/format";
import { MISSION_PRESETS } from "@/lib/mission-presets";

import { formatDuration, type RecordedIndexEntry } from "./helpers";

/**
 * "Quick start": the four one-click example missions and, when a recording
 * exists, a way to watch one without spending any model quota. Secondary to
 * the guided builder above it.
 */
export function GuidedStart({
  busy,
  recorded,
  replayLoading,
  replayError,
  onLaunch,
  onReplay,
}: {
  busy: boolean;
  recorded: RecordedIndexEntry[] | null;
  replayLoading: boolean;
  replayError: string | null;
  onLaunch: (goal: string) => void;
  onReplay: (key: string, speed: number) => void;
}) {
  const recordings = (recorded ?? []).slice(0, 3);
  return (
    <section aria-label="Quick start" className="mt-6">
      <h2 className="text-sm font-medium">Quick start</h2>
      <p className="mt-0.5 text-xs text-muted">
        One click launches a ready-made mission. The agents shown are the ones the Orchestrator
        will most likely pick.
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {MISSION_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={busy}
            onClick={() => onLaunch(p.goal)}
            title={p.goal}
            className="kit-t kit-focus kit-press kit-lift flex min-h-11 flex-col items-start rounded-xl border border-hairline bg-surface-1 p-3.5 text-left shadow-[var(--e1)] hover:border-white/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="text-sm font-medium">{p.title}</span>
            <span className="mt-3 flex items-center gap-1">
              {p.agents.map((slug) => (
                <AgentGlyph key={slug} slug={slug} name={agentDisplayName(slug)} size="sm" />
              ))}
              <span className="sr-only">
                Agents: {p.agents.map(agentDisplayName).join(", ")}
              </span>
            </span>
            <span className="mt-3 flex w-full items-center justify-between text-xs text-muted">
              <span>{p.eta}</span>
              <span className="inline-flex items-center gap-1 text-[var(--accent-soft)]">
                Launch
                <Icon name="arrow-right" className="h-3.5 w-3.5" />
              </span>
            </span>
          </button>
        ))}
      </div>

      {recordings.length > 0 && (
        <div className="mt-4 rounded-xl border border-hairline bg-surface-1 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status="recorded" />
            <p className="text-sm font-medium">Watch a recorded mission</p>
          </div>
          <p className="mt-1 text-xs text-muted">
            A real run captured earlier, replayed on the same board. It is always labelled as a
            recording and uses no AI quota.
          </p>
          <ul className="mt-3 space-y-3">
            {recordings.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 basis-56 text-sm leading-snug">
                  {r.goal}
                  {r.real_duration_ms != null && (
                    <span className="block text-xs tabular-nums text-muted">
                      The real run took {formatDuration(r.real_duration_ms)}
                    </span>
                  )}
                </span>
                <span className="flex gap-2">
                  <Button
                    size="sm"
                    icon="play"
                    loading={replayLoading}
                    disabled={replayLoading}
                    onClick={() => onReplay(r.key, 3)}
                  >
                    Watch at 3×
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={replayLoading}
                    onClick={() => onReplay(r.key, 1)}
                  >
                    Real time
                  </Button>
                </span>
              </li>
            ))}
          </ul>
          {replayError && (
            <p role="alert" className="mt-2 text-xs text-danger-soft">
              {replayError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
