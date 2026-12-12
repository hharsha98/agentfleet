"use client";

import { useState } from "react";

import { Panel } from "@/components/dash/panel";

import { BudgetMeter } from "./budget-meter";
import { ControlPanel, WhatHappened } from "./control-panel";
import { DecisionBar } from "./decision-bar";
import { EvidenceTable } from "./evidence-table";
import { FinishCard } from "./finish-card";
import { GenerationTimeline } from "./generation-timeline";
import { LabHeader } from "./lab-header";
import { buildChartPoints, findCandidate, rollbackTarget } from "./lab-logic";
import { AGENT_TEXT, BTN_SECONDARY } from "./lab-ui";
import { PlaybookDiff } from "./playbook-diff";
import { ScoreChart } from "./score-chart";
import { StepStream } from "./step-stream";
import type { LabState, Playbook } from "./types";
import { useLab } from "./use-lab";

function LabSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading the lab">
      <div className="h-24 animate-pulse-soft rounded-xl bg-surface-1" />
      <div className="h-48 animate-pulse-soft rounded-xl bg-surface-1" />
      <div className="h-64 animate-pulse-soft rounded-xl bg-surface-1" />
    </div>
  );
}

function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/30 bg-hue-red/10 p-5"
    >
      <h2 className="text-base font-semibold text-hue-red">The lab could not load</h2>
      <p className="text-sm text-foreground/90">{message}</p>
      <button type="button" onClick={onRetry} className={BTN_SECONDARY}>
        Retry
      </button>
    </div>
  );
}

function TeamSetup({ state }: { state: LabState }) {
  const { task } = state;
  return (
    <Panel
      title="The setup"
      description={`${task.name} for ${task.company}. ${task.description}`}
      hue="green"
    >
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {task.team.map((m) => (
          <li key={m.role} className="rounded-lg border border-hairline bg-surface-2 p-3">
            <p className={`text-sm font-medium ${AGENT_TEXT[m.role] ?? "text-foreground"}`}>
              {m.role}
            </p>
            <p className="mt-1 text-xs text-muted">{m.job}</p>
          </li>
        ))}
        <li className="rounded-lg border border-hairline bg-surface-2 p-3">
          <p className={`text-sm font-medium ${AGENT_TEXT.Evaluator}`}>Evaluator</p>
          <p className="mt-1 text-xs text-muted">{task.evaluator}</p>
        </li>
        <li className="rounded-lg border border-hairline bg-surface-2 p-3">
          <p className={`text-sm font-medium ${AGENT_TEXT.Coach}`}>Coach</p>
          <p className="mt-1 text-xs text-muted">{task.coach}</p>
        </li>
      </ul>
    </Panel>
  );
}

export function LabClient() {
  const lab = useLab();
  const { state, cycle, running, replay } = lab;
  // The user's pick is only valid for the candidate that was current when they made it.
  const [pick, setPick] = useState<{ key: string; forCandidate: string | null } | null>(null);

  if (!state) {
    return (
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <LabHeader phase={null} running={false} />
        {lab.stateError ? (
          <ErrorCard message={lab.stateError} onRetry={() => void lab.retryState()} />
        ) : (
          <LabSkeleton />
        )}
      </main>
    );
  }

  const candidate = findCandidate(state.generations);
  const champion: Playbook | null =
    state.champion ?? state.generations.find((g) => g.status === "champion") ?? null;
  const points = buildChartPoints(state.generations, cycle);
  const championPoint = champion ? points.find((p) => p.key === champion.id) : undefined;
  const championHeldout = championPoint?.heldout ?? champion?.heldout_score ?? null;

  const defaultKey = candidate?.id ?? champion?.id ?? null;
  const pickKey =
    pick && pick.forCandidate === (candidate?.id ?? null) && points.some((p) => p.key === pick.key)
      ? pick.key
      : null;
  const selectedKey = pickKey ?? defaultKey;
  const selected = state.generations.find((g) => g.id === selectedKey) ?? null;
  const parent =
    (selected?.parent_id ? state.generations.find((g) => g.id === selected.parent_id) : null) ??
    (selected && selected.status === "candidate" && champion && champion.id !== selected.id
      ? champion
      : null);

  const select = (key: string) => {
    setPick({ key, forCandidate: candidate?.id ?? null });
    const gen = state.generations.find((g) => g.id === key);
    if (gen?.cycle_id && !running && !replay && cycle?.id !== gen.cycle_id) {
      void lab.viewCycle(gen.cycle_id);
    }
  };

  const replaying = replay !== null;
  const cycleDone = !!cycle && cycle.status !== "running";
  const decisionPending =
    !!cycle && !!candidate && candidate.id === cycle.candidate_id;
  const showFinish =
    cycleDone && !!cycle && (cycle.status === "failed" || cycle.verdict === "failed" || decisionPending);

  const missingNote =
    replaying && cycleDone && cycle?.candidate_id && !candidate
      ? "This recording does not include the new playbook's text, so the comparison cannot be shown. Everything else (steps, scores, checks) is from the real run."
      : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <LabHeader phase={cycle?.phase ?? null} running={running} />

      {showFinish && cycle ? (
        <FinishCard
          cycle={cycle}
          heldoutCount={state.cases.heldout.length}
          replaying={replaying}
          busy={lab.busy}
          onPromote={() => candidate && void lab.promote(candidate.id)}
          onRunAgain={() => void lab.start()}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <ControlPanel
            state={state}
            running={running}
            replay={replay}
            recorded={lab.recorded}
            startNote={lab.startNote}
            pollError={lab.pollError}
            busy={lab.busy}
            onStart={() => void lab.start()}
            onStartReplay={() => lab.startReplay(3)}
            onSetSpeed={lab.setReplaySpeed}
            onStopReplay={lab.stopReplay}
            onReset={() => void lab.reset()}
            onRetryWatch={lab.retryWatch}
          />
          <WhatHappened cycle={cycle} running={running} state={state} />
        </div>
        <div className="min-w-0">
          <StepStream events={cycle?.events ?? []} running={running} />
        </div>
      </div>

      <GenerationTimeline points={points} selectedKey={selectedKey} onSelect={select} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <ScoreChart points={points} championHeldout={championHeldout} />
        </div>
        <div className="min-w-0">
          <BudgetMeter budget={cycle?.budget ?? null} limits={state.limits} recorded={replaying} />
        </div>
      </div>

      <PlaybookDiff before={parent} after={selected} missingNote={missingNote} />

      <DecisionBar
        key={candidate?.id ?? "no-candidate"}
        candidate={candidate}
        rollbackTo={rollbackTarget(champion, state.generations)}
        cycle={cycle}
        running={running}
        replaying={replaying}
        busy={lab.busy}
        note={lab.actionNote}
        onDismissNote={lab.dismissActionNote}
        onPromote={(id) => void lab.promote(id)}
        onReject={(id) => void lab.reject(id)}
        onRollback={() => void lab.rollback()}
      />

      <EvidenceTable cycle={cycle} state={state} />

      <TeamSetup state={state} />
    </main>
  );
}
