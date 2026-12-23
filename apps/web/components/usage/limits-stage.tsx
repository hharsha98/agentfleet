"use client";

// The way a question takes: three limits stand between it and the AI model.
// Press one to close it and read what a visitor would see. Only the shared cap
// carries a number here, because that is the one the server reports.

import { useState } from "react";

import { rateLimitText } from "@/components/dash/format";
import { Button } from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { Meter, row, Stage, type StageLink, type StageNode } from "@/components/room";

import { formatUsd, type Budget, type UsageToday } from "./logic";

type GateId = "speed" | "agent" | "shared";

type Gate = { id: GateId; icon: IconName; label: string; title: string; body: string; message: string };

const ORDER: GateId[] = ["speed", "agent", "shared"];

function usedUp(limit: number): string {
  const n = limit.toLocaleString("en-US");
  return `Today's AI allowance is used up (${n} of ${n} tokens). Nothing is broken: this is a real daily limit, and it refills at 00:00 UTC.`;
}

export function LimitsStage({ budgets, today }: { budgets: Budget[]; today: UsageToday | null }) {
  const [closed, setClosed] = useState<GateId | null>(null);
  const shared = budgets.find((b) => b.agent_id === null) ?? null;
  const own = budgets.filter((b) => b.agent_id !== null).length;
  const cap = shared?.daily_token_limit ?? null;
  const usd = shared?.daily_usd_limit ?? null;

  const gates: Gate[] = [
    {
      id: "speed",
      icon: "timer",
      label: "Speed limit",
      title: "Too many questions in a row",
      body: "Every visitor may ask only so often. One busy visitor cannot slow the agents down for the others.",
      message: rateLimitText("600"),
    },
    {
      id: "agent",
      icon: "bot",
      label: "Agent's cap",
      title: "One agent used its share",
      body:
        own > 0
          ? `${own} ${own === 1 ? "agent has" : "agents have"} a daily cap of its own. The other agents keep working when it is reached.`
          : "An agent can have a daily cap of its own. Right now none has one, so this gate is always open.",
      message: usedUp(50_000),
    },
    {
      id: "shared",
      icon: "network",
      label: "Shared cap",
      title: "Everybody's allowance for today is gone",
      body: `All agents together share one daily allowance${cap !== null ? ` of ${cap.toLocaleString("en-US")} tokens` : ""}${usd !== null ? `${cap !== null ? " or" : " of"} ${formatUsd(usd).replace(/\.?0+$/, "")}` : ""}. It starts again at midnight UTC.`,
      message: usedUp(cap ?? 200_000),
    },
  ];
  const stop = closed ? ORDER.indexOf(closed) : -1;
  const spots = row(5, { y: 44, from: 10, to: 90 });

  const nodes: StageNode[] = [
    {
      id: "you",
      label: "Your question",
      icon: "chat",
      ...spots[0],
      size: "md",
      caption: "Every question starts here, from Chat, a mission, a workflow or an automation.",
    },
    ...gates.map((gate, i): StageNode => ({
      id: gate.id,
      label: gate.label,
      icon: gate.icon,
      ...spots[i + 1],
      size: "md",
      state: closed === gate.id ? "failed" : stop >= 0 && i > stop ? "dim" : "done",
      caption: closed === gate.id ? `Closed: ${gate.title.toLowerCase()}.` : `${gate.label}. Press to see what happens when it closes.`,
    })),
    {
      id: "model",
      label: "AI model",
      icon: "sparkle",
      hue: "violet",
      ...spots[4],
      size: "md",
      state: stop >= 0 ? "dim" : "idle",
      caption: stop >= 0 ? "The question never gets here, so nothing is used." : "Only now the model answers, and the answer is counted.",
    },
  ];
  const ids = nodes.map((n) => n.id);
  const links: StageLink[] = ids.slice(1).map((to, i) => ({ from: ids[i], to, state: stop >= 0 && i > stop ? "idle" : "done" }));
  const open = gates.find((x) => x.id === closed) ?? null;

  return (
    <div data-tour="limits">
      <Stage
        nodes={nodes}
        links={links}
        ariaLabel="Three limits between a question and the AI model"
        caption="Three limits stand before the model. Press one to close it."
        height="clamp(270px, 22vw, 310px)"
        selectedId={closed}
        onSelect={(id) => setClosed((c) => (ORDER.includes(id as GateId) && c !== id ? (id as GateId) : null))}
      />
      <div className="room-panel mt-4 p-5 sm:p-6" aria-live="polite">
        {open ? (
          <div className="grid gap-5 md:grid-cols-2 md:items-center">
            <div>
              <p className="font-display text-[26px] leading-tight text-foreground">{open.title}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{open.body}</p>
              <Button className="mt-4" variant="secondary" size="sm" onClick={() => setClosed(null)}>
                Open it again
              </Button>
            </div>
            <figure className="rounded-xl border border-hue-red/30 bg-hue-red/[0.07] p-4">
              <figcaption className="text-xs text-muted">What you would read, with example numbers</figcaption>
              <p className="mt-1.5 flex items-start gap-2 text-sm leading-relaxed text-foreground">
                <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
                {open.message}
              </p>
            </figure>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 md:items-center">
            <div>
              <p className="font-display text-[26px] leading-tight text-foreground">
                {today && cap !== null && today.tokens >= cap ? "The shared limit is reached" : "All three are open right now"}
              </p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted">
                They keep the agents fair and the bill small. Press a limit in the picture to close it and see what a visitor would read.
              </p>
            </div>
            {today && cap !== null ? (
              <Meter label="Shared by everyone today" value={today.tokens} max={cap} format={(v) => v.toLocaleString("en-US")} />
            ) : (
              <p className="text-[15px] text-muted">No shared daily cap is set.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
