"use client";

// The Blueprint table: say what you are building, tap blocks, slide the number
// of people up, and try the system before anyone builds it. The picture stays in
// view beside the controls (above them on a phone), so every change is seen the
// moment it is made. Links, copies and hints come from simple, tested rules (see
// blocks.ts and simulate.ts) and are labelled as rules of thumb, never as AI.

import { useMemo, useState } from "react";

import { Button, Chip, Field, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room/lit";
import { useMedia } from "@/lib/use-media";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import {
  BLOCKS,
  IDEAS,
  LAYERS,
  PRIORITIES,
  SLIDER_MAX,
  composeArchitectRequest,
  copiesFor,
  formatUsers,
  goodToKnow,
  normalizeSelection,
  readCopiesFor,
  sliderFromUsers,
  usersFromSlider,
  type BlockId,
  type Idea,
  type PriorityId,
} from "./blocks";
import { BlueprintPicture } from "./blueprint-picture";

const START_IDEA = IDEAS[0];

/** The slider's effect right where the finger is: one small server per copy. */
function Copies({ users, hasBackend, hasDb }: { users: number; hasBackend: boolean; hasDb: boolean }) {
  const copies = copiesFor(users);
  const readCopies = hasDb ? readCopiesFor(users) : 0;
  if (!hasBackend)
    return <p className="text-[13px] text-muted">Add a Backend to see how many copies of it this many people need.</p>;
  return (
    <div className="space-y-2">
      <div aria-hidden className="flex min-h-8 flex-wrap gap-1.5">
        {Array.from({ length: copies }, (_, i) => (
          <span
            key={i}
            className="room-node-in flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/[0.05]"
          >
            <Icon name="server" className="room-ink h-4 w-4" />
          </span>
        ))}
      </div>
      <p className="text-[13px] leading-snug text-muted">
        Rule of thumb: about {copies === 1 ? "one copy" : `${copies} copies`} of the Backend
        {readCopies > 0 ? ` and ${readCopies} read-only copies of the Database` : ""}.
      </p>
    </div>
  );
}

export function ArchitectBench({ busy, onRun, time }: BenchProps) {
  const [selection, setSelection] = useState<BlockId[]>(() => normalizeSelection(START_IDEA.blocks));
  const [idea, setIdea] = useState(START_IDEA.text);
  const [ideaId, setIdeaId] = useState<string | null>(START_IDEA.id);
  const [slider, setSlider] = useState(() => sliderFromUsers(START_IDEA.users));
  const [priorities, setPriorities] = useState<PriorityId[]>(START_IDEA.priorities);
  const wide = useMedia("(min-width: 1024px)");
  const tall = useMedia("(min-height: 840px)");
  // Four rows of tiles with labels need room: a low window gets smaller tiles instead of a cut picture.
  const small = wide && !tall;
  const wideHeight = small ? "clamp(360px, calc(100svh - 430px), 440px)" : "clamp(440px, calc(100svh - 470px), 560px)";

  const users = usersFromSlider(slider);
  const hints = useMemo(() => goodToKnow({ blocks: selection, users, priorities }), [selection, users, priorities]);
  const request = composeArchitectRequest({ idea, blocks: selection, users, priorities });

  function toggle(id: BlockId) {
    setSelection((cur) => normalizeSelection(cur.includes(id) ? cur.filter((b) => b !== id) : [...cur, id]));
    setIdeaId(null);
  }

  function applyIdea(item: Idea) {
    setSelection(normalizeSelection(item.blocks));
    setIdea(item.text);
    setIdeaId(item.id);
    setSlider(sliderFromUsers(item.users));
    setPriorities(item.priorities);
  }

  function togglePriority(id: PriorityId) {
    // At most two: a third pick replaces the oldest one.
    setPriorities((cur) => (cur.includes(id) ? cur.filter((p) => p !== id) : [...cur, id].slice(-2)));
  }

  const picture = (
    <BlueprintPicture
      selection={selection}
      users={users}
      hints={hints}
      height={wide ? wideHeight : "clamp(420px, 52vw, 500px)"}
      small={small}
      main={
        wide ? (
          <Button icon="sparkle" disabled={busy} onClick={() => onRun(request)}>
            {busy ? "Working on it" : "Ask the architect"}
          </Button>
        ) : undefined
      }
      onRemove={toggle}
      onClear={() => {
        setSelection([]);
        setIdeaId(null);
      }}
      onExample={() => applyIdea(START_IDEA)}
    />
  );

  const promise =
    selection.length === 0
      ? "No blocks picked: the architect will choose for you."
      : "Ask the architect for the full plan: a drawing, the risks and what to build first.";

  const controls = (
    <div className="space-y-8">
      <BenchSection title="What are you building?" hint="Tap an idea, or write your own in a few words.">
        <div className="flex flex-wrap gap-2">
          {IDEAS.map((item) => (
            <Chip key={item.id} selected={ideaId === item.id} onClick={() => applyIdea(item)}>
              {item.label}
            </Chip>
          ))}
        </div>
        <Field label="Your idea" className="[&>label]:sr-only">
          <TextInput
            value={idea}
            maxLength={140}
            onChange={(e) => {
              setIdea(e.target.value);
              setIdeaId(null);
            }}
            placeholder="For example: an online shop for plants"
          />
        </Field>
      </BenchSection>

      <BenchSection title="Pick your blocks" hint="Tap to add. Tap again to take away.">
        <div className="space-y-4">
          {LAYERS.map((layer) => (
            <div key={layer.id}>
              <p className="mb-2 text-[13px] text-muted">{layer.label}</p>
              <div className="flex flex-wrap gap-2">
                {BLOCKS.filter((b) => b.layer === layer.id).map((b) => {
                  const on = selection.includes(b.id);
                  return (
                    <LitButton
                      key={b.id}
                      hue={b.hue}
                      selected={on}
                      title={b.purpose}
                      onClick={() => toggle(b.id)}
                      className="kit-press inline-flex h-10 items-center gap-2 px-3 text-sm text-foreground"
                    >
                      <Icon
                        name={on ? "check" : b.icon}
                        className="h-4 w-4 shrink-0 text-[color-mix(in_oklab,var(--room)_60%,white)]"
                      />
                      {b.label}
                    </LitButton>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="How many people use it?" hint="Slide it and watch the Backend grow.">
        <div className="space-y-2">
          <p className="font-display text-5xl leading-none tabular-nums text-foreground" aria-hidden>
            {formatUsers(users)}
            <span className="ml-2 text-lg text-muted">people</span>
          </p>
          <input
            type="range"
            className="kit-range w-full"
            min={0}
            max={SLIDER_MAX}
            step={5}
            value={slider}
            onChange={(e) => setSlider(Number(e.target.value))}
            aria-label="How many people use it"
            aria-valuetext={`${formatUsers(users)} people`}
            style={{ ["--kit-fill" as string]: `${(slider / SLIDER_MAX) * 100}%` }}
          />
          <div className="flex justify-between text-[12px] text-muted" aria-hidden>
            <span>100</span>
            <span>10,000</span>
            <span>1 million</span>
            <span>10 million</span>
          </div>
        </div>
        <Copies users={users} hasBackend={selection.includes("backend")} hasDb={selection.includes("db")} />
      </BenchSection>

      <BenchSection title="What matters most?" hint="Pick one or two.">
        <div className="flex flex-wrap gap-2">
          {PRIORITIES.map((p) => (
            <Chip key={p.id} selected={priorities.includes(p.id)} onClick={() => togglePriority(p.id)}>
              {p.label}
            </Chip>
          ))}
        </div>
      </BenchSection>
    </div>
  );

  if (!wide) {
    return (
      <div className="space-y-8">
        {picture}
        {controls}
        <p className="text-[13px] leading-snug text-muted">{promise}</p>
        <RunBar label="Ask the architect" icon="sparkle" busy={busy} onClick={() => onRun(request)} note={time} />
        <RequestFold text={request} />
      </div>
    );
  }
  // The brief lays these two out next to its own heading (see BriefPane).
  return (
    <>
      <div className="col-start-1 row-start-3">{controls}</div>
      <div className="sticky top-20 col-start-2 row-span-3 row-start-1 space-y-3 self-start">
        {picture}
        <p className="text-[13px] text-muted">{promise}</p>
        <RequestFold text={request} />
      </div>
    </>
  );
}
