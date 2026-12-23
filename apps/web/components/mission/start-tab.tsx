"use client";

import { useMemo, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { LitButton, LitCard, RecordedTag, RoomSection } from "@/components/room";
import { MISSION_PRESETS } from "@/lib/mission-presets";

import { agentLabel, goalSentence, laneOf, plainDuration } from "./board-logic";
import { Composer, type ComposerState } from "./composer";
import type { MissionRun, RecordedIndexEntry } from "./helpers";
import { composeRecipe, findRecipe, likelyTeam } from "./recipes";
import { TeamStage } from "./team-stage";
import { useRecordedPreview } from "./use-mission-hooks";

// What each ready-made mission gives you, in one line.
const GIVES: Record<string, string> = {
  frameworks: "A one-page recommendation you can hand to a team.",
  "langgraph-videos": "Three good videos and a week-long study plan.",
  "ev-charging": "A side-by-side look at the five biggest networks.",
  "support-assistant": "An architecture sketch with a human approval step.",
};

const LANE_NAME = { next: "Up next", working: "Working now", done: "Done" } as const;

/** A tiny, still picture of the recording's finished board: real step titles, no motion. */
function MiniBoard({ run }: { run: MissionRun }) {
  const tasks = (run.tasks ?? []).filter((t) => t.status !== "superseded");
  return (
    <div aria-hidden className="grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-black/30 p-3">
      {(["next", "working", "done"] as const).map((lane) => (
        <div key={lane} className="min-w-0 space-y-1.5">
          <p className="text-xs text-muted">{LANE_NAME[lane]}</p>
          {tasks
            .filter((t) => laneOf(t.status) === lane)
            .map((t) => (
              <div key={t.id} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] p-1.5">
                <AgentGlyph slug={t.agent_slug} name={agentLabel(t.agent_slug, t.agent_name)} size="sm" />
                <span className="truncate text-xs text-foreground/80">{t.title}</span>
              </div>
            ))}
        </div>
      ))}
    </div>
  );
}

export function StartTab({
  composer,
  setComposer,
  busy,
  error,
  onLaunch,
  onDismissError,
  recorded,
  replayLoading,
  replayError,
  onReplay,
}: {
  composer: ComposerState;
  setComposer: (next: ComposerState) => void;
  busy: boolean;
  error: string | null;
  onLaunch: (goal: string) => void;
  onDismissError: () => void;
  recorded: RecordedIndexEntry[] | null;
  replayLoading: boolean;
  replayError: string | null;
  onReplay: (key: string, speed: number) => void;
}) {
  const recipe = findRecipe(composer.recipeId);
  const goal = useMemo(
    () => (recipe ? composeRecipe(recipe, composer.values) : composer.text.trim().length >= 3 ? composer.text.trim() : ""),
    [recipe, composer],
  );
  const draft = recipe ? composeRecipe(recipe, composer.values) : composer.text;
  const team = likelyTeam(composer.recipeId, draft);
  const rec = recorded?.[0] ?? null;
  const preview = useRecordedPreview(rec?.key ?? null);
  const [launched, setLaunched] = useState<string | null>(null);

  return (
    <div>
      <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <Composer
            state={composer}
            onChange={setComposer}
            goal={goal}
            busy={busy && launched === "composer"}
            error={launched === "composer" ? error : null}
            onLaunch={() => {
              setLaunched("composer");
              onLaunch(goal);
            }}
            onDismissError={onDismissError}
          />
        </div>
        <div className="lg:col-span-5" data-tour="team">
          <TeamStage team={team} goal={draft} />
        </div>
      </div>

      <RoomSection title="Start with one click" hint="Ready-made missions. The agents shown are the ones the planner will most likely pick.">
        <div data-tour="quick" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MISSION_PRESETS.map((p) => (
            <LitButton
              key={p.id}
              disabled={busy}
              onClick={() => {
                setLaunched(p.id);
                onLaunch(p.goal);
              }}
              className="flex min-h-[10.5rem] flex-col p-4 text-foreground"
            >
              <span className="flex items-center gap-1.5">
                {p.agents.map((slug) => (
                  <AgentGlyph key={slug} slug={slug} name={agentLabel(slug)} size="md" />
                ))}
              </span>
              <span className="mt-4 block text-base font-medium leading-snug">{p.title}</span>
              <span className="mt-1.5 block text-[13px] leading-snug text-muted">{GIVES[p.id]}</span>
              <span className="mt-auto flex items-center justify-between pt-4 text-[13px] text-muted">
                <span>{p.eta.replace(/[\u2013\u2014]/g, " to ")}</span>
                <span className="rounded-full border border-[var(--room)]/50 bg-[var(--room)]/10 px-3 py-1 text-[13px] room-ink">{busy && launched === p.id ? "Starting" : "Launch"}</span>
              </span>
            </LitButton>
          ))}
        </div>
        {error && launched !== "composer" ? (
          <p role="alert" className="mt-4 text-sm text-danger-soft">
            {error}
          </p>
        ) : null}
      </RoomSection>

      {rec ? (
        <RoomSection title="Watch one first" hint="See a finished mission play out on the real board. It costs nothing.">
          <LitCard data-tour="recorded" className="grid gap-6 p-5 sm:p-6 lg:grid-cols-12 lg:items-center lg:gap-10">
            <div className="lg:col-span-6">
              <RecordedTag capturedAt={rec.captured_at ?? undefined} durationMs={rec.real_duration_ms ?? undefined} />
              <h3 className="mt-3 line-clamp-3 text-xl font-medium leading-snug">{goalSentence(rec.goal)}</h3>
              <p className="mt-2 max-w-[52ch] text-[15px] leading-relaxed text-muted">
                {rec.real_duration_ms != null
                  ? `The real run took ${plainDuration(rec.real_duration_ms)}. You can watch it in ${plainDuration(rec.real_duration_ms / 3)}, or at real speed.`
                  : "Watch it quickly, or at real speed."}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button
                  icon="play"
                  loading={replayLoading}
                  onClick={() => onReplay(rec.key, 3)}
                >
                  {rec.real_duration_ms != null ? `Play in ${plainDuration(rec.real_duration_ms / 3)}` : "Play it quickly"}
                </Button>
                <Button variant="secondary" disabled={replayLoading} onClick={() => onReplay(rec.key, 1)}>
                  Real time
                </Button>
              </div>
              {replayError ? (
                <p role="alert" className="mt-3 text-sm text-danger-soft">
                  {replayError}
                </p>
              ) : null}
            </div>
            <div className="lg:col-span-6">{preview ? <MiniBoard run={preview} /> : null}</div>
          </LitCard>
        </RoomSection>
      ) : null}
    </div>
  );
}
