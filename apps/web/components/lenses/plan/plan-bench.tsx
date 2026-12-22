"use client";

import { useState } from "react";

import { Chip, Field, Segmented, TextArea } from "@/components/kit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { DEFAULT_GOAL, GOAL_IDEAS, SIZES, composePlanRequest, type SizeId } from "./plan";

export function PlanBench({ busy, onRun }: BenchProps) {
  const [goal, setGoal] = useState(DEFAULT_GOAL);
  const [size, setSize] = useState<SizeId>(5);
  const request = composePlanRequest(goal, size);
  return (
    <div className="space-y-7">
      <BenchSection title="What is your goal?" hint="One sentence is enough.">
        <Field label="Goal" className="[&>label]:sr-only">
          <TextArea value={goal} rows={2} autoGrow maxHeight={200} maxLength={300} onChange={(e) => setGoal(e.target.value)} className="font-display !text-[1.4rem] !leading-snug" />
        </Field>
        <div className="flex flex-wrap gap-2">
          {GOAL_IDEAS.map((g) => (
            <Chip key={g} selected={goal === g} onClick={() => setGoal(g)}>
              {g}
            </Chip>
          ))}
        </div>
      </BenchSection>
      <BenchSection title="How big a team?" hint="A bigger team means more, smaller steps.">
        <Segmented ariaLabel="Team size" value={String(size)} onChange={(v) => setSize(Number(v) as SizeId)} options={SIZES.map((s) => ({ value: String(s.id), label: s.text }))} />
      </BenchSection>
      <div className="space-y-3">
        <RunBar label="Plan it" icon="network" busy={busy} disabled={goal.trim().length < 5} onClick={() => onRun(request)} />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
