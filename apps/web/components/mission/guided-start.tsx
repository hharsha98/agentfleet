"use client";

import { AgentGlyph } from "@/components/agent-visual";
import { HUE_CLASSES } from "@/components/landing/icons";
import { agentDisplayName } from "@/components/workflow/format";
import { MISSION_PRESETS } from "@/lib/mission-presets";

import { formatDuration, type RecordedIndexEntry } from "./helpers";
import { agentHue } from "./live-parts";

/**
 * The idle state of /missions: four one-click example missions and, when a
 * recording exists, a way to watch one without spending any model quota.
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
    <section aria-label="Example missions" className="mt-5">
      <p className="text-sm font-medium">Not sure what to ask? Start with one of these.</p>
      <p className="mt-0.5 text-xs text-muted">
        One click launches it. The agents listed are the ones the Orchestrator will most likely pick.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {MISSION_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={busy}
            onClick={() => onLaunch(p.goal)}
            className="af-card af-hover-nav flex min-h-11 cursor-pointer flex-col items-start bg-surface-1 p-4 text-left disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span className="text-sm font-semibold">{p.title}</span>
            <span className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted">{p.goal}</span>
            <span className="mt-3 flex flex-wrap items-center gap-1.5">
              {p.agents.map((slug) => {
                const hue = agentHue(slug);
                return (
                  <span
                    key={slug}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] ${HUE_CLASSES[hue].tile} ${HUE_CLASSES[hue].icon}`}
                  >
                    <AgentGlyph slug={slug} name={agentDisplayName(slug)} size="xs" />
                    {agentDisplayName(slug)}
                  </span>
                );
              })}
            </span>
            <span className="mt-3 flex w-full items-center justify-between font-mono text-[11px] text-muted">
              <span>{p.eta}</span>
              <span className="text-accent">Launch →</span>
            </span>
          </button>
        ))}
      </div>

      {recordings.length > 0 && (
        <div className="mt-5 rounded-lg border border-hairline bg-white/[0.02] p-4">
          <p className="text-sm font-medium">Or watch a recorded mission</p>
          <p className="mt-0.5 text-xs text-muted">
            A real run captured earlier, replayed on this same board. It is always labelled as a
            recording and uses no AI quota.
          </p>
          <ul className="mt-3 space-y-2">
            {recordings.map((r) => (
              <li key={r.key} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 flex-1 basis-56 text-xs leading-snug">
                  {r.goal}
                  {r.real_duration_ms != null && (
                    <span className="text-muted">
                      {" "}
                      · the real run took {formatDuration(r.real_duration_ms)}
                    </span>
                  )}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    disabled={replayLoading}
                    onClick={() => onReplay(r.key, 3)}
                    className="inline-flex min-h-10 cursor-pointer items-center rounded-md bg-accent px-3 py-2 text-xs font-medium text-white transition-opacity duration-200 hover:opacity-90 disabled:opacity-40"
                  >
                    {replayLoading ? "Loading…" : "Watch at 3×"}
                  </button>
                  <button
                    type="button"
                    disabled={replayLoading}
                    onClick={() => onReplay(r.key, 1)}
                    className="inline-flex min-h-10 cursor-pointer items-center rounded-md border border-hairline px-3 py-2 text-xs transition-colors duration-200 hover:border-accent/40 disabled:opacity-40"
                  >
                    Real time
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {replayError && (
            <p role="alert" className="mt-2 text-xs text-red-300">
              {replayError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
