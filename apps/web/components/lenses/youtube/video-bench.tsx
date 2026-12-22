"use client";

import { useState } from "react";

import { Chip, Field, Segmented, TextInput } from "@/components/kit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import { DEFAULT_VIDEO_BRIEF, LENGTHS, LEVELS, TOPIC_IDEAS, composeVideoRequest, type LengthId, type LevelId } from "./video-logic";

export function VideoBench({ busy, onRun }: BenchProps) {
  const [topic, setTopic] = useState(DEFAULT_VIDEO_BRIEF.topic);
  const [level, setLevel] = useState<LevelId>(DEFAULT_VIDEO_BRIEF.level);
  const [length, setLength] = useState<LengthId>(DEFAULT_VIDEO_BRIEF.length);
  const [count, setCount] = useState(DEFAULT_VIDEO_BRIEF.count);
  const request = composeVideoRequest({ topic, level, length, count });

  return (
    <div className="space-y-7">
      <BenchSection title="What do you want to learn?" hint="A few words are enough.">
        <Field label="Topic" className="[&>label]:sr-only">
          <TextInput value={topic} maxLength={120} onChange={(e) => setTopic(e.target.value)} placeholder="For example: how batteries work" />
        </Field>
        <div className="flex flex-wrap gap-2">
          {TOPIC_IDEAS.map((t) => (
            <Chip key={t} selected={topic.toLowerCase() === t.toLowerCase()} onClick={() => setTopic(t)}>
              {t}
            </Chip>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="How much do you know already?">
        <Segmented ariaLabel="Level" value={level} onChange={(v) => setLevel(v as LevelId)} options={LEVELS.map((l) => ({ value: l.id, label: l.label }))} />
      </BenchSection>

      <BenchSection title="How long should the videos be?">
        <Segmented ariaLabel="Length" value={length} onChange={(v) => setLength(v as LengthId)} options={LENGTHS.map((l) => ({ value: l.id, label: l.label }))} />
      </BenchSection>

      <BenchSection title="How many videos?">
        <div className="flex items-center gap-4">
          <input
            type="range"
            className="kit-range min-w-0 flex-1"
            min={3}
            max={6}
            step={1}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            aria-label="How many videos"
            style={{ ["--kit-fill" as string]: `${((count - 3) / 3) * 100}%` }}
          />
          <span className="w-8 text-center font-display text-4xl tabular-nums text-foreground" aria-hidden>
            {count}
          </span>
        </div>
      </BenchSection>

      <div className="space-y-3">
        <RunBar label="Find videos" icon="video" busy={busy} onClick={() => onRun(request)} />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
