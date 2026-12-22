"use client";

import { useState } from "react";

import { Chip, Field, TextArea } from "@/components/kit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { MAX_NOTES, NEEDS, SAMPLE_MEETINGS, composeNotesRequest, type Need } from "./notes";

/** A few chat lines of the meeting, shown like a message preview. */
function Preview({ text }: { text: string }) {
  return (
    <span className="mt-2 block space-y-1">
      {text
        .split("\n")
        .slice(0, 2)
        .map((l, i) => (
          <span key={i} className="block truncate rounded-lg bg-white/[0.06] px-2.5 py-1 text-[12.5px] text-muted">
            {l}
          </span>
        ))}
    </span>
  );
}

export function MeetingBench({ busy, onRun }: BenchProps) {
  const [text, setText] = useState(SAMPLE_MEETINGS[0].text);
  const [sample, setSample] = useState<string | null>(SAMPLE_MEETINGS[0].id);
  const [needs, setNeeds] = useState<Need[]>([...NEEDS]);
  const request = composeNotesRequest(text, needs);
  const empty = text.trim().length < 20;

  return (
    <div className="@container min-w-0 space-y-7">
      <BenchSection title="Pick a meeting to try" hint="Or paste your own below.">
        <div className="grid min-w-0 grid-cols-1 gap-2.5 @lg:grid-cols-3">
          {SAMPLE_MEETINGS.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={sample === m.id}
              onClick={() => {
                setText(m.text);
                setSample(m.id);
              }}
              className={`kit-t kit-focus kit-press min-w-0 rounded-xl border p-3.5 text-left ${
                sample === m.id ? "border-[color-mix(in_oklab,var(--room)_70%,white)] bg-[#1a1a23]" : "border-hairline bg-[#14141b] hover:border-white/25"
              }`}
            >
              <span className="block text-sm font-medium text-foreground">{m.title}</span>
              <span className="block text-[12.5px] text-muted">{m.people}</span>
              <Preview text={m.text} />
            </button>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="The notes or chat">
        <Field label="Meeting notes" className="[&>label]:sr-only">
          <TextArea
            value={text}
            rows={6}
            autoGrow
            maxHeight={360}
            maxLength={MAX_NOTES}
            placeholder="Paste meeting notes, a transcript or a chat here."
            onChange={(e) => {
              setText(e.target.value);
              setSample(null);
            }}
          />
        </Field>
      </BenchSection>

      <BenchSection title="What do you need?">
        <div className="flex flex-wrap gap-2">
          {NEEDS.map((n) => (
            <Chip key={n} selected={needs.includes(n)} onClick={() => setNeeds((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]))}>
              {n}
            </Chip>
          ))}
        </div>
      </BenchSection>

      <div className="space-y-3">
        <RunBar label="Make the notes" icon="list-checks" busy={busy} disabled={empty} onClick={() => onRun(request)} note={empty ? "Pick a meeting or paste some notes." : undefined} />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
