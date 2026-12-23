"use client";

// A run told as plain sentences: who did what, newest at the bottom. Each line
// has a small tile for the agent, a thin line joins the lines, and the time
// sits on the right. Only the newest line of a live story shimmers.

import { useState, type CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon, type IconName } from "@/components/landing/icons";

export type StoryTone = "live" | "done" | "warn" | "fail" | "info";

export type StoryItem = {
  id: string;
  text: string;
  agentSlug?: string;
  icon?: IconName;
  tone?: StoryTone;
  /** A relative or clock time, already formatted ("2 minutes ago"). */
  at?: string;
  detail?: string;
};

const TONE_ICON: Record<StoryTone, IconName> = {
  live: "activity",
  done: "check",
  warn: "alert-triangle",
  fail: "x",
  info: "info",
};

const TONE_VAR: Record<StoryTone, string> = {
  live: "var(--room)",
  done: "var(--hue-green)",
  warn: "var(--hue-amber)",
  fail: "var(--hue-red)",
  info: "var(--room)",
};

const TONE_WORD: Record<StoryTone, string> = {
  live: "in progress",
  done: "done",
  warn: "needs a look",
  fail: "failed",
  info: "",
};

function StoryRow({
  item,
  last,
  newest,
}: {
  item: StoryItem;
  last: boolean;
  newest: boolean;
}) {
  const tone = item.tone ?? "info";
  const visual = item.agentSlug ? AGENT_VISUALS[item.agentSlug] : undefined;
  const hue = visual?.hue ?? (item.agentSlug ? hueForSlug(item.agentSlug) : null);
  const icon = item.icon ?? visual?.icon ?? (item.agentSlug ? "bot" : TONE_ICON[tone]);
  // The tile wears the agent's own colour; the tone shows on the small badge.
  const nodeVar = hue ? `var(--hue-${hue})` : TONE_VAR[tone];
  const live = tone === "live";

  return (
    <li className="relative flex gap-4 pb-5 last:pb-0">
      {last ? null : (
        <span
          aria-hidden
          className="absolute left-[15px] top-9 bottom-0 w-px"
          style={{ background: "linear-gradient(180deg, rgb(255 255 255 / 0.18), rgb(255 255 255 / 0.05))" }}
        />
      )}
      <span
        aria-hidden
        className="stage-tile relative flex h-8 w-8 shrink-0 items-center justify-center"
        data-state={live ? "active" : "idle"}
        style={{ "--node": nodeVar, borderRadius: 10 } as CSSProperties}
      >
        <span className="h-4 w-4" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
          <Icon name={icon} className="block h-full w-full" />
        </span>
        {tone !== "info" && tone !== "live" ? (
          <span
            className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full ring-2 ring-[#131319]"
            style={{ background: TONE_VAR[tone], color: "#10100f" }}
          >
            <Icon name={TONE_ICON[tone]} className="h-2.5 w-2.5" />
          </span>
        ) : null}
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <p
          aria-live={newest ? "polite" : undefined}
          className={`text-[15px] leading-snug text-foreground ${newest && live ? "room-shimmer" : ""}`}
        >
          {item.text}
          {TONE_WORD[tone] ? <span className="sr-only">, {TONE_WORD[tone]}</span> : null}
        </p>
        {item.detail ? <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-muted">{item.detail}</p> : null}
      </div>
      {item.at ? <span className="shrink-0 pt-1.5 text-xs tabular-nums text-muted">{item.at}</span> : null}
    </li>
  );
}

export function Story({
  items,
  ariaLabel,
  max = 6,
}: {
  items: StoryItem[];
  ariaLabel: string;
  max?: number;
}) {
  const [all, setAll] = useState(false);
  const hidden = Math.max(0, items.length - max);
  const shown = all || hidden === 0 ? items : items.slice(items.length - max);

  return (
    <div>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="kit-t kit-focus kit-press mb-4 ml-12 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:bg-white/[0.06] hover:text-foreground sm:h-8"
        >
          <Icon name="chevron-down" className={`h-3.5 w-3.5 ${all ? "rotate-180" : ""}`} />
          {all ? "Show fewer steps" : `Show all ${items.length} steps`}
        </button>
      ) : null}
      <ol aria-label={ariaLabel}>
        {shown.map((item, i) => (
          <StoryRow key={item.id} item={item} last={i === shown.length - 1} newest={i === shown.length - 1} />
        ))}
      </ol>
    </div>
  );
}
