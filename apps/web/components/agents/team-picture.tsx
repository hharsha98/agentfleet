"use client";

// "How a team works together": one small picture you can play. It is an
// example, labelled as one: nothing in it is running until you press Play.

import { useEffect, useMemo, useRef, useState } from "react";

import { Button, LinkButton } from "@/components/kit";
import { RecordedTag, Stage, waves, type StageLink, type StageNode, type StageState } from "@/components/room";

type Step = { at: number; caption: string; states: Record<string, StageState>; links: Record<string, "idle" | "active" | "done"> };

const NODE_IDS = ["goal", "planner", "research", "writer", "check", "result"] as const;

const STEPS: Step[] = [
  {
    at: 0,
    caption: "You give the team one goal.",
    states: { goal: "done", planner: "active" },
    links: { "goal-planner": "active" },
  },
  {
    at: 1100,
    caption: "The planner splits it and hands each part to a specialist.",
    states: { goal: "done", planner: "done", research: "active", writer: "active", check: "active" },
    links: { "goal-planner": "done", "planner-research": "active", "planner-writer": "active", "planner-check": "active" },
  },
  {
    at: 3000,
    caption: "They work at the same time, each with its own tools.",
    states: { goal: "done", planner: "done", research: "done", writer: "active", check: "done" },
    links: { "goal-planner": "done", "planner-research": "done", "planner-writer": "active", "planner-check": "done" },
  },
  {
    at: 4000,
    caption: "The planner puts the pieces together.",
    states: { goal: "done", planner: "done", research: "done", writer: "done", check: "done", result: "active" },
    links: {
      "goal-planner": "done",
      "planner-research": "done",
      "planner-writer": "done",
      "planner-check": "done",
      "research-result": "active",
      "writer-result": "active",
      "check-result": "active",
    },
  },
  {
    at: 5200,
    caption: "One finished answer. This was an example, not a live run.",
    states: { goal: "done", planner: "done", research: "done", writer: "done", check: "done", result: "done" },
    links: {
      "goal-planner": "done",
      "planner-research": "done",
      "planner-writer": "done",
      "planner-check": "done",
      "research-result": "done",
      "writer-result": "done",
      "check-result": "done",
    },
  },
];

const REST_CAPTION = "An example team. Press Play to watch how a goal gets done.";

export function TeamPicture() {
  const [step, setStep] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  function play() {
    timers.current.forEach(clearTimeout);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm) {
      setStep(STEPS.length - 1);
      return;
    }
    timers.current = STEPS.map((s, i) => setTimeout(() => setStep(i), s.at));
  }

  const pos = useMemo(
    () =>
      waves([["goal"], ["planner"], ["research", "writer", "check"], ["result"]], {
        from: 12,
        to: 88,
        top: 15,
        bottom: 75,
      }),
    [],
  );

  const current = step === null ? null : STEPS[step];
  const nodes: StageNode[] = [
    { id: "goal", label: "Your goal", icon: "target", hue: "blue", size: "md", caption: "You start with a goal in your own words." },
    { id: "planner", label: "The planner", agentSlug: "orchestrator", size: "md", caption: "Splits the goal into parts and picks who does what." },
    { id: "research", label: "Researcher", agentSlug: "deep-research", size: "md", caption: "Looks things up on the live web." },
    { id: "writer", label: "Writer", agentSlug: "creative-writer", size: "md", caption: "Turns facts into clear text." },
    { id: "check", label: "Fact checker", agentSlug: "fact-checker", size: "md", caption: "Checks that the claims hold up." },
    { id: "result", label: "Finished work", icon: "check", hue: "green", size: "md", caption: "One answer that is ready to use." },
  ].map((n) => ({ ...n, ...pos[n.id], state: current?.states[n.id] ?? "idle" }) as StageNode);

  const pairs: [string, string][] = [
    ["goal", "planner"],
    ["planner", "research"],
    ["planner", "writer"],
    ["planner", "check"],
    ["research", "result"],
    ["writer", "result"],
    ["check", "result"],
  ];
  const links: StageLink[] = pairs.map(([from, to], i) => ({
    from,
    to,
    state: current?.links[`${from}-${to}`] ?? "idle",
    bend: to === "result" ? (i % 2 === 0 ? -8 : 8) : 0,
  }));

  return (
    <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
      <div className="lg:col-span-4">
        <ol className="space-y-5">
          {[
            ["1", "You give a goal.", "Say what you want in plain words."],
            ["2", "The planner splits it.", "Each part goes to the specialist who is best at it."],
            ["3", "They finish it together.", "The specialists work side by side and you get one answer."],
          ].map(([n, head, body]) => (
            <li key={n} className="flex gap-3.5">
              <span className="room-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-[13px] font-medium">
                {n}
              </span>
              <p className="text-[15px] leading-snug text-muted">
                <span className="text-foreground">{head}</span> {body}
              </p>
            </li>
          ))}
        </ol>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon="play" onClick={play} disabled={step !== null && step < STEPS.length - 1}>
            {step === null ? "Play the example" : step < STEPS.length - 1 ? "Playing" : "Play again"}
          </Button>
          <LinkButton href="/missions" variant="ghost" iconRight="arrow-right">
            Give the fleet a real goal
          </LinkButton>
        </div>
        <div className="mt-4">
          <RecordedTag kind="sample" />
        </div>
      </div>
      <div className="min-w-0 lg:col-span-8">
        <Stage
          nodes={NODE_IDS.map((id) => nodes.find((n) => n.id === id)!)}
          links={links}
          ariaLabel="An example of a team of agents finishing a goal"
          caption={current?.caption ?? REST_CAPTION}
          height="clamp(370px, 32vw, 440px)"
          tilt={false}
        />
      </div>
    </div>
  );
}
