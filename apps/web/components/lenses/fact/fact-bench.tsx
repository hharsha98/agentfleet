"use client";

import { useState } from "react";

import { Field, TextArea } from "@/components/kit";
import { LitButton } from "@/components/room/lit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { EXAMPLE_CLAIMS, composeClaimRequest } from "./verdict";

export function FactBench({ busy, onRun, time }: BenchProps) {
  // A famous claim waits in the box, so the first click already works.
  const [claim, setClaim] = useState<string>(EXAMPLE_CLAIMS[0]);
  const request = composeClaimRequest(claim);

  return (
    <div className="space-y-7">
      <BenchSection title="What do you want checked?" hint="Write a claim you heard, or tap one below.">
        <Field label="Your claim" className="[&>label]:sr-only">
          <TextArea
            value={claim}
            maxLength={400}
            rows={3}
            onChange={(e) => setClaim(e.target.value)}
            placeholder="For example: Goldfish only remember things for three seconds"
            className="font-display !text-[1.5rem] !leading-snug"
          />
        </Field>
      </BenchSection>

      <BenchSection title="Or try a famous one">
        <div className="grid gap-2.5 sm:grid-cols-2">
          {EXAMPLE_CLAIMS.map((c) => (
            <LitButton
              key={c}
              selected={claim === c}
              onClick={() => setClaim(c)}
              className="flex min-h-[4.25rem] items-center px-4 py-3 text-[15px] leading-snug text-foreground"
            >
              {c}
            </LitButton>
          ))}
        </div>
      </BenchSection>

      <RunBar
        label="Check this claim"
        icon="scale"
        busy={busy}
        disabled={claim.trim().length < 6}
        onClick={() => onRun(request)}
        note={claim.trim().length < 6 ? "Write or pick a claim first." : time}
      />
      <RequestFold text={request} />
    </div>
  );
}
