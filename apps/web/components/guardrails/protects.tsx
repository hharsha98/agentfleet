"use client";

// Three cards under the checkpoint. Everything said here is true of the code in
// services/guardrails.py and the places that call it (chat, graph and pydantic runtimes).

import { useState } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import { LitButton, LitCard, LitLink } from "@/components/room";

type Spot = {
  id: string;
  label: string;
  icon: IconName;
  checked: boolean;
  text: string;
};

const SPOTS: Spot[] = [
  {
    id: "page",
    label: "A web page",
    icon: "globe",
    checked: true,
    text: "When an agent reads a page from the web, the page arrives as the answer of a tool. The guard looks at it before the agent does.",
  },
  {
    id: "tool",
    label: "A tool's answer",
    icon: "plug",
    checked: true,
    text: "Every tool answer is looked at: web search, your documents, connected tools. A match gets the security notice, and the run shows a guard event.",
  },
  {
    id: "message",
    label: "Your message",
    icon: "chat",
    checked: false,
    text: "What you type to an agent is not looked at by the guard. You are the one giving the orders.",
  },
];

function WhereProtected() {
  const [pick, setPick] = useState("page");
  const spot = SPOTS.find((s) => s.id === pick) ?? SPOTS[0];
  return (
    <LitCard className="flex flex-col rounded-2xl p-5 sm:p-6">
      <h3 className="text-base font-medium text-foreground">
        See where this protects you
      </h3>
      <div
        className="mt-4 grid grid-cols-3 gap-2"
        role="group"
        aria-label="Where the guard looks"
      >
        {SPOTS.map((s) => (
          <LitButton
            key={s.id}
            selected={pick === s.id}
            onClick={() => setPick(s.id)}
            className="flex flex-col items-center gap-1.5 rounded-xl px-1.5 py-3 text-center text-[13px] leading-tight text-foreground"
          >
            <span className="room-ink h-5 w-5">
              <Icon name={s.icon} className="block h-full w-full" />
            </span>
            {s.label}
          </LitButton>
        ))}
      </div>
      <p
        className={`mt-4 inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
          spot.checked
            ? "border-hue-green/35 bg-hue-green/12 text-ok-soft"
            : "border-dashed border-white/25 text-muted"
        }`}
      >
        <Icon name={spot.checked ? "check" : "minus"} className="h-3.5 w-3.5" />
        {spot.checked ? "Checked" : "Not checked"}
      </p>
      <p
        key={spot.id}
        className="room-link-in mt-2 text-sm leading-relaxed text-muted"
        style={{ "--d": "0ms" } as React.CSSProperties}
      >
        {spot.text}
      </p>
    </LitCard>
  );
}

export function GuardrailCards() {
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-tour="cards">
      <WhereProtected />

      <LitCard className="flex flex-col rounded-2xl p-5 sm:p-6">
        <h3 className="text-base font-medium text-foreground">
          Attack a whole agent
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          One message is a start. Open an agent and run its red-team test: a
          batch of tricks fired at that agent, and a count of how many it
          refused.
        </p>
        <div className="mt-auto pt-5">
          <LitLink
            href="/agents"
            className="inline-flex h-10 items-center gap-2 rounded-lg px-3.5 text-sm text-foreground"
          >
            Pick an agent to attack
            <Icon name="arrow-right" className="h-4 w-4" />
          </LitLink>
        </div>
      </LitCard>

      <LitCard className="flex flex-col rounded-2xl p-5 sm:p-6">
        <h3 className="text-base font-medium text-foreground">
          What it cannot do
        </h3>
        <ul className="mt-2 space-y-2 text-sm leading-relaxed text-muted">
          <li>
            It knows certain phrases. Reworded, misspelled or foreign attacks
            can slip through.
          </li>
          <li>It reads what tools bring back, not what you type.</li>
          <li>It adds a warning. It does not delete the words.</li>
        </ul>
      </LitCard>
    </div>
  );
}
