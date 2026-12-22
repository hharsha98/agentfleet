"use client";

import { useState } from "react";

import { Chip } from "@/components/kit";
import { LitButton } from "@/components/room/lit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { CodeBox } from "./code-box";
import { FOCUS, MAX_CODE, SAMPLES, composeReviewRequest, type Focus } from "./findings";

export function ReviewBench({ busy, onRun }: BenchProps) {
  const [code, setCode] = useState(SAMPLES[0].code);
  const [sample, setSample] = useState<string | null>(SAMPLES[0].id);
  const [focus, setFocus] = useState<Focus[]>(["Bugs", "Security"]);
  const language = SAMPLES.find((s) => s.id === sample)?.language;
  const request = composeReviewRequest(code, focus, language);
  const empty = code.trim().length === 0;

  return (
    <div className="space-y-7">
      <BenchSection title="Try a sample with a hidden bug" hint="Each one has bugs planted in it. Can the reviewer find them?">
        <div className="grid gap-2.5 sm:grid-cols-3">
          {SAMPLES.map((s) => (
            <LitButton
              key={s.id}
              selected={sample === s.id}
              onClick={() => {
                setCode(s.code);
                setSample(s.id);
              }}
              className="px-4 py-3 text-sm font-medium text-foreground"
            >
              {s.title}
            </LitButton>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="Your code" hint="Paste your own, or change the sample.">
        <CodeBox
          value={code}
          max={MAX_CODE}
          onChange={(v) => {
            setCode(v);
            setSample(null);
          }}
        />
      </BenchSection>

      <BenchSection title="What should it look for?">
        <div className="flex flex-wrap gap-2">
          {FOCUS.map((f) => (
            <Chip key={f} selected={focus.includes(f)} onClick={() => setFocus((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]))}>
              {f}
            </Chip>
          ))}
        </div>
      </BenchSection>

      <div className="space-y-3">
        <RunBar
          label="Review my code"
          icon="code"
          busy={busy}
          disabled={empty}
          onClick={() => onRun(request)}
          note={empty ? "Paste some code first." : undefined}
        />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
