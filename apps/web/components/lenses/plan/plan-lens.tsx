"use client";

import Link from "next/link";
import { useMemo } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";

import { cutText } from "@/lib/text-cut";

import { capitalFirst } from "../shared/sentence";
import type { LensProps } from "../types";
import { agentName, goalFromRequest, missionLink, parsePlan } from "./plan";

export function PlanLens({ run }: LensProps) {
  const steps = useMemo(() => parsePlan(run.answer), [run.answer]);
  const goal = useMemo(() => goalFromRequest(run.prompt) ?? (cutText(run.prompt.replace(/\s+/g, " ").trim(), 300) || null), [run.prompt]);
  if (steps.length < 2) return null;
  return (
    <section className="space-y-4">
      <h2 className="font-display text-3xl text-foreground">The plan in {steps.length} steps</h2>
      <ol className="space-y-3">
        {steps.map((s) => (
          <li key={s.n} className="flex gap-4 rounded-2xl border border-hairline bg-[#14141b] p-4">
            <span className="w-7 shrink-0 text-center font-display text-4xl leading-none text-muted" aria-hidden>
              {s.n}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-[16px] font-medium leading-snug text-foreground">
                <span className="sr-only">Step {s.n}: </span>
                {s.title}
              </h3>
              {s.detail ? <p className="mt-1 text-[14.5px] leading-relaxed text-muted">{capitalFirst(s.detail)}</p> : null}
              {s.agents.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {s.agents.map((slug) => (
                    <p key={slug} className="inline-flex items-center gap-2 rounded-full bg-white/[0.07] py-1 pl-1.5 pr-3 text-[13px] text-foreground">
                      <AgentGlyph slug={slug} name={agentName(slug)} size="sm" />
                      {agentName(slug)}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {goal ? (
        <Link
          href={missionLink(goal)}
          className="kit-t kit-focus kit-press inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-5 text-[15px] font-medium text-white hover:brightness-110"
        >
          <Icon name="rocket" className="h-4 w-4" />
          Run this plan as a mission
        </Link>
      ) : null}
    </section>
  );
}
