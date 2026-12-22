"use client";

import { useState } from "react";

import { Field, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room/lit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { TonePad } from "./tone-pad";
import { FORMATS, composeWriterRequest, defaultWriterState, toneWords } from "./writer-logic";

export function WriterBench({ slug, busy, onRun }: BenchProps & { slug: string }) {
  const formats = FORMATS[slug] ?? FORMATS["creative-writer"];
  const [state, setState] = useState(() => defaultWriterState(slug));
  const request = composeWriterRequest(slug, state);
  const email = slug === "outreach";

  return (
    <div className="space-y-7">
      <BenchSection title={email ? "What kind of email?" : "What do you want to write?"}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {formats.map((f) => (
            <LitButton
              key={f.id}
              selected={state.format === f.id}
              onClick={() => setState((s) => ({ ...s, format: f.id }))}
              className="flex min-h-[5.5rem] flex-col items-center justify-center gap-2 px-3 py-3 text-center text-sm font-medium text-foreground"
            >
              <Icon name={f.icon} className="h-6 w-6" />
              {f.label}
            </LitButton>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="How should it sound?" hint={`Now: ${toneWords(state.tone)}.`}>
        <TonePad value={state.tone} onChange={(tone) => setState((s) => ({ ...s, tone }))} />
      </BenchSection>

      <BenchSection title="What is it about?">
        <Field label="Topic" className="[&>label]:sr-only">
          <TextArea value={state.topic} rows={3} maxLength={500} onChange={(e) => setState((s) => ({ ...s, topic: e.target.value }))} />
        </Field>
      </BenchSection>

      <div className="space-y-3">
        <RunBar label="Write it" icon="wand" busy={busy} disabled={state.topic.trim().length < 5} onClick={() => onRun(request)} />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
