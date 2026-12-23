"use client";

// The arena: two model tiles facing each other, and between them the start
// button, then the real clock, then who was first. A tile is a button: press it
// to choose that lane's model from friendly cards. The link between them
// carries light only while a duel is really running.

import { useEffect, useRef, useState } from "react";

import { Button, TextInput, Toggle } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton, Stage, type StageNode, type StageState } from "@/components/room";
import { useMedia } from "@/lib/use-media";

import { clockText, modelFace, type DuelVerdict } from "./duel-logic";
import type { AgentChoice } from "./task-panel";

export type ArenaLane = { model: string; state: StageState };

function ModelCard({
  id,
  selected,
  takenBy,
  onPick,
}: {
  id: string;
  selected: boolean;
  takenBy: string | null;
  onPick: (id: string) => void;
}) {
  const face = modelFace(id);
  return (
    <LitButton
      selected={selected}
      disabled={takenBy !== null}
      onClick={() => onPick(id)}
      className="flex min-h-[64px] w-full items-center gap-3 rounded-xl px-3.5 py-3"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] room-ink">
        <Icon name="sparkle" className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{face.name}</span>
        <span className="block truncate text-xs text-muted">
          {takenBy ? `Already ${takenBy}` : `From ${face.provider}${face.free ? ", free" : ""}`}
        </span>
      </span>
      {selected ? <Icon name="check" className="h-4 w-4 shrink-0 room-ink" /> : null}
    </LitButton>
  );
}

export function ModelChooser({
  side,
  models,
  value,
  other,
  onPick,
  onClose,
  agentModels,
}: {
  side: "a" | "b";
  models: string[];
  value: string;
  other: string;
  onPick: (model: string) => void;
  onClose: () => void;
  agentModels: (AgentChoice & { model: string })[];
}) {
  const [typed, setTyped] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  // The cards open under the picture, often below the edge of the screen: bring them in.
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    boxRef.current?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [side]);
  const where = side === "a" ? "first" : "second";
  const typedClean = typed.trim();
  const typedProblem = typedClean && typedClean === other ? "That one is already on the other side." : "";
  return (
    <div ref={boxRef} className="room-panel mt-4 scroll-mb-6 scroll-mt-24 p-4 sm:p-5" data-chooser={side}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-medium text-foreground">Pick the model for the {where} answer</h3>
          <p className="mt-0.5 text-[13px] text-muted">The other side cannot use the same one.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
      {models.length > 0 ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {models.map((m) => (
            <li key={m}>
              <ModelCard
                id={m}
                selected={m === value}
                takenBy={m === other ? (side === "a" ? "in the second answer" : "in the first answer") : null}
                onPick={(id) => {
                  onPick(id);
                  onClose();
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-muted">The list of models could not be loaded. You can still type a name below.</p>
      )}
      <details className="mt-4 border-t border-hairline pt-3 text-sm">
        <summary className="kit-focus -mx-1 cursor-pointer rounded px-1 py-2 text-muted hover:text-foreground">More ways to choose</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`model-name-${side}`} className="text-[13px] font-medium text-foreground">
              Type a model name
            </label>
            <div className="mt-1.5 flex gap-2">
              <TextInput id={`model-name-${side}`} value={typed} maxLength={120} onChange={(e) => setTyped(e.target.value)} placeholder="Name as your provider writes it" />
              <Button
                variant="secondary"
                disabled={!typedClean || Boolean(typedProblem)}
                onClick={() => {
                  onPick(typedClean);
                  setTyped("");
                  onClose();
                }}
              >
                Use it
              </Button>
            </div>
            {typedProblem ? <p className="mt-1 text-xs text-danger-soft">{typedProblem}</p> : null}
          </div>
          {agentModels.length > 0 ? (
            <div>
              <label htmlFor={`model-agent-${side}`} className="text-[13px] font-medium text-foreground">
                Or use the model of an agent
              </label>
              <select
                id={`model-agent-${side}`}
                value=""
                onChange={(e) => {
                  const a = agentModels.find((x) => x.id === e.target.value);
                  if (a && a.model !== other) {
                    onPick(a.model);
                    onClose();
                  }
                }}
                className="kit-focus mt-1.5 h-10 w-full rounded-lg border border-hairline bg-surface-0 px-3 text-sm text-foreground"
              >
                <option value="">Choose an agent</option>
                {agentModels.map((a) => (
                  <option key={a.id} value={a.id} disabled={a.model === other}>
                    {a.name.replace(/\s*\u2192\s*/g, " to ")}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      </details>
    </div>
  );
}

export type ArenaPhase = "ready" | "running" | "over";

function Middle({
  phase,
  taskTitle,
  elapsedMs,
  verdict,
  canStart,
  hint,
  onStart,
}: {
  phase: ArenaPhase;
  taskTitle: string;
  elapsedMs: number;
  verdict: DuelVerdict;
  canStart: boolean;
  hint: string;
  onStart: () => void;
}) {
  return (
    <div
      data-phase={phase}
      className="absolute left-1/2 top-[80%] z-[3] w-[min(300px,92%)] text-center [transform:translate(-50%,-50%)] sm:top-[45%] sm:w-[272px] sm:rounded-2xl sm:border sm:border-white/12 sm:bg-[#0c0c12]/88 sm:px-5 sm:py-5"
    >
      {phase === "running" ? (
        <div role="status">
          <p className="font-display text-[46px] leading-none tabular-nums text-foreground sm:text-[56px]" aria-hidden>
            {clockText(elapsedMs)}
          </p>
          <p className="mt-2 text-[13px] text-muted">{verdict.note}</p>
        </div>
      ) : (
        <>
          <p className="font-display text-balance text-[24px] leading-tight text-foreground sm:text-[28px]" aria-live="polite">
            {phase === "over" ? verdict.headline : taskTitle}
          </p>
          <p className="mt-1 text-[13px] text-muted">{phase === "over" ? verdict.note : canStart ? "Same words for both" : hint}</p>
          <Button className="mt-3 sm:mt-4" size={phase === "over" ? "md" : "lg"} variant={phase === "over" ? "secondary" : "primary"} icon={phase === "over" ? "refresh" : "play"} disabled={!canStart} onClick={onStart}>
            {phase === "over" ? "Run it again" : "Start the duel"}
          </Button>
        </>
      )}
    </div>
  );
}

export function Arena({
  a,
  b,
  blind,
  hidden,
  choosing,
  onChoose,
  onBlind,
  onSurprise,
  onStart,
  phase,
  taskTitle,
  elapsedMs,
  verdict,
  canStart,
  hint,
  canSurprise,
}: {
  a: ArenaLane;
  b: ArenaLane;
  blind: boolean;
  /** Names are masked until the vote: only while a blind duel is on screen. */
  hidden: boolean;
  choosing: "a" | "b" | null;
  onChoose: (side: "a" | "b" | null) => void;
  onBlind: (on: boolean) => void;
  onSurprise: () => void;
  onStart: () => void;
  phase: ArenaPhase;
  /** The name of the ready task, or "Your own task". */
  taskTitle: string;
  elapsedMs: number;
  verdict: DuelVerdict;
  canStart: boolean;
  hint: string;
  canSurprise: boolean;
}) {
  const running = phase === "running";
  // On a phone the start button sits under the models, so they stand higher: a long name may take two lines.
  const y = useMedia("(max-width: 639px)") ? 30 : 40;
  const nodes: StageNode[] = [
    {
      id: "a",
      label: hidden ? "Model A" : modelFace(a.model).name || "Pick a model",
      icon: hidden ? "eye" : "sparkle",
      hue: "blue",
      x: 18,
      y,
      size: "lg",
      state: a.state,
      caption: hidden
        ? "Hidden until you vote. Press to change the model."
        : `First answer: ${modelFace(a.model).name}. Press to choose another model.`,
    },
    {
      id: "b",
      label: hidden ? "Model B" : modelFace(b.model).name || "Pick a model",
      icon: hidden ? "eye" : "sparkle",
      hue: "violet",
      x: 82,
      y,
      size: "lg",
      state: b.state,
      caption: hidden
        ? "Hidden until you vote. Press to change the model."
        : `Second answer: ${modelFace(b.model).name}. Press to choose another model.`,
    },
  ];
  const bothDone = a.state === "done" && b.state === "done";

  return (
    <div data-tour="arena">
      <Stage
        nodes={nodes}
        links={[{ from: "a", to: "b", state: running ? "active" : bothDone ? "done" : "idle" }]}
        ariaLabel="Two models, one task"
        caption="Press a tile to choose its model. Both get the same task at the same moment."
        height="clamp(350px, 27vw, 380px)"
        selectedId={choosing}
        onSelect={(id) => onChoose(choosing === id ? null : (id as "a" | "b"))}
      >
        <Middle phase={phase} taskTitle={taskTitle} elapsedMs={elapsedMs} verdict={verdict} canStart={canStart} hint={hint} onStart={onStart} />
      </Stage>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button variant="secondary" icon="wand" disabled={running || !canSurprise} onClick={onSurprise}>
          Surprise me
        </Button>
        <Toggle checked={blind} onChange={onBlind} label="Blind test" disabled={running} />
        <p className="basis-full text-[13px] text-muted sm:basis-auto">
          {blind ? "The two swap places at random. Their names stay hidden until you vote." : "Hide the names and judge only by the answers."}
        </p>
      </div>
    </div>
  );
}
