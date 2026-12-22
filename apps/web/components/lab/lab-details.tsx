"use client";

// Everything technical or rare lives here: the full story of the run, what it
// used, the models behind the team, who does what, and an honest note on how
// far the result can be trusted.

import { useId, useState, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import { Meter, RoomPanel, Story, type StoryItem } from "@/components/room";

import { formatElapsed } from "./lab-logic";
import { LOOP_STEPS, plainDuration, stepIndex, type Beat } from "./lab-story";
import type { CycleBody, LabLimits, LabState } from "./types";

const STEP_ICON: Record<string, IconName> = {
  try: "pencil",
  marked: "clipboard-list",
  learn: "sparkle",
  retry: "refresh",
  decide: "scale",
};

function Fold({
  title,
  children,
  testId,
}: {
  title: string;
  children: ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-t border-white/[0.07] first:border-t-0" data-testid={testId}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="kit-t kit-focus flex min-h-12 w-full cursor-pointer items-center justify-between gap-4 text-left text-sm font-medium text-foreground"
        >
          {title}
          <Icon name="chevron-down" className={`h-4 w-4 shrink-0 text-muted ${open ? "rotate-180" : ""}`} />
        </button>
      </h3>
      <div id={id} hidden={!open} className="pb-5">
        {open ? children : null}
      </div>
    </div>
  );
}

/** "How far can you trust this?" Plain and honest. */
export function TrustFold({ state }: { state: LabState }) {
  const train = state.cases.train.length;
  const fresh = state.cases.heldout.length;
  return (
    <RoomPanel as="aside">
      <Fold title="How far can you trust this?" testId="trust-fold">
        <div className="max-w-[68ch] space-y-3 text-sm leading-relaxed text-foreground/90">
          <p>
            It is a small test: {train + fresh} made-up emails, {train} for practice and {fresh} fresh ones. A gain of a
            few points on {fresh} emails can be luck.
          </p>
          <p>
            Each reply is marked by fixed yes or no questions, which count for 80 percent, and by a short AI judgement of
            tone and clarity, which counts for 20 percent.
          </p>
          <p>
            What it shows: the method works. The coach only sees mistakes on the practice emails, so a gain on the fresh
            emails is a fair sign the new playbook learned something general.
          </p>
          <p>What it does not show: that the new playbook is right for real customers. A person should always decide.</p>
        </div>
      </Fold>
    </RoomPanel>
  );
}

export function DetailsFold({
  state,
  cycle,
  beats,
  shown,
  running,
  limits,
}: {
  state: LabState;
  cycle: CycleBody | null;
  beats: Beat[];
  shown: number;
  running: boolean;
  limits: LabLimits;
}) {
  const items: StoryItem[] = beats.slice(0, shown).map((b, i, all) => ({
    id: b.key,
    text: b.text,
    icon: STEP_ICON[b.step],
    tone: running && i === all.length - 1 ? "live" : b.tone === "info" ? "info" : b.tone,
    at: formatElapsed(b.elapsedMs),
    detail: i === 0 || all[i - 1].step !== b.step ? LOOP_STEPS[stepIndex(b.step)].label : undefined,
  }));
  const budget = cycle?.budget ?? null;
  const models = state.models;
  const { task } = state;

  return (
    <RoomPanel title="Details" hint="The full story of the run, what it used and who does what.">
      <Fold title="What happened, step by step" testId="story-fold">
        {items.length === 0 ? (
          <p className="text-sm text-muted">Nothing has happened yet. The steps appear here as the cycle goes.</p>
        ) : (
          <Story items={items} ariaLabel="Every step of the cycle" max={8} />
        )}
      </Fold>
      <Fold title="What this cycle used">
        {budget ? (
          <div className="grid max-w-[560px] gap-5">
            <Meter label="AI calls" value={budget.calls} max={budget.max_calls} />
            <Meter label="Words processed (tokens)" value={budget.tokens} max={budget.max_tokens} />
            <Meter
              label="Time"
              value={budget.seconds}
              max={budget.max_seconds}
              format={(v) => plainDuration(v * 1000)}
            />
            <p className="text-[13px] text-muted">
              A cycle stops by itself at {limits.max_calls} calls, {limits.max_tokens.toLocaleString()} tokens or{" "}
              {plainDuration(limits.max_seconds * 1000)}.
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">
            A cycle stops by itself at {limits.max_calls} calls, {limits.max_tokens.toLocaleString()} tokens or{" "}
            {plainDuration(limits.max_seconds * 1000)}. Numbers appear here once a cycle has run.
          </p>
        )}
      </Fold>
      <Fold title="Who does what">
        <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {task.team.map((m) => (
            <li key={m.role} className="text-sm">
              <span className="font-medium text-foreground">{m.role}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{m.job}</span>
            </li>
          ))}
          <li className="text-sm">
            <span className="font-medium text-foreground">Checker</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">{task.evaluator}</span>
          </li>
          <li className="text-sm">
            <span className="font-medium text-foreground">Coach</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">{task.coach}</span>
          </li>
        </ul>
      </Fold>
      {models && (models.team || models.coach || models.judge) ? (
        <Fold title="Which AI models are used">
          <dl className="grid max-w-[460px] grid-cols-[7rem_1fr] gap-y-2 text-sm">
            {models.team ? (
              <>
                <dt className="text-muted">The team</dt>
                <dd className="text-foreground">{models.team}</dd>
              </>
            ) : null}
            {models.coach ? (
              <>
                <dt className="text-muted">The coach</dt>
                <dd className="text-foreground">{models.coach}</dd>
              </>
            ) : null}
            {models.judge ? (
              <>
                <dt className="text-muted">The judge</dt>
                <dd className="text-foreground">{models.judge}</dd>
              </>
            ) : null}
          </dl>
        </Fold>
      ) : null}
    </RoomPanel>
  );
}
