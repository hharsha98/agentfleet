"use client";

// Usage as one picture: today's allowance in the middle, the busiest agents of
// the last seven days around it. A bigger tile used more. Press an agent to
// open it, or the last tile to see everybody.

import { shortTitle } from "@/components/agents/agent-copy";
import { compactNumber } from "@/components/dash/format";
import { orbit, Ring, Stage, type StageNode } from "@/components/room";

import { gauge, rankAgents, type Budget, type UsageSummary } from "./logic";

const AROUND = 6;

/** Shown faintly while nobody has asked anything yet, so the picture is never empty. */
const WAITING: { slug: string; name: string }[] = [
  { slug: "deep-research", name: "Deep Research" },
  { slug: "data-analyst", name: "Data Analyst" },
  { slug: "creative-writer", name: "Creative Writer" },
  { slug: "code-reviewer", name: "Code Reviewer" },
  { slug: "system-architect", name: "System Architect" },
  { slug: "fact-checker", name: "Fact Checker" },
];

function count(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export function UsageStage({
  summary,
  budgets,
  failed,
  onDays,
  onEveryone,
}: {
  /** Null while the numbers load, or when they could not be read. */
  summary: UsageSummary | null;
  budgets: Budget[] | null;
  failed: boolean;
  onDays: () => void;
  onEveryone: () => void;
}) {
  const today = summary?.today ?? null;
  const cap = budgets?.find((b) => b.agent_id === null)?.daily_token_limit ?? null;
  const g = today ? gauge(today.tokens, cap) : null;
  const ranked = rankAgents(summary?.per_agent ?? []).filter((a) => a.tokens > 0);
  const shown = ranked.length > AROUND ? ranked.slice(0, AROUND - 1) : ranked;
  const rest = ranked.slice(shown.length);
  const nobody = summary !== null && ranked.length === 0;
  const spots = orbit(nobody ? WAITING.length : shown.length + (rest.length > 0 ? 1 : 0), { cx: 50, cy: 45, rx: 37, ry: 34, startDeg: -120 });
  const restShare = rest.reduce((sum, a) => sum + a.share, 0);

  const nodes: StageNode[] = [
    {
      id: "today",
      label: "Today",
      icon: "gauge",
      quiet: true,
      x: 50,
      y: 45,
      size: "lg",
      caption: !today
        ? "Counting what was used today."
        : cap !== null
          ? `Today so far: ${today.tokens.toLocaleString("en-US")} of ${cap.toLocaleString("en-US")} tokens, in ${count(today.messages, "question", "questions")}.`
          : `Today so far: ${today.tokens.toLocaleString("en-US")} tokens, in ${count(today.messages, "question", "questions")}. No limit is set.`,
    },
    ...shown.map((a, i): StageNode => {
      const name = a.agent_name.replace(/\s*\u2192\s*/g, " to ");
      return {
        id: a.agent_slug,
        label: shortTitle(name, 28),
        agentSlug: a.agent_slug,
        ...spots[i],
        size: a.share >= 0.1 ? "md" : "sm",
        badge: `${Math.max(1, Math.round(a.share * 100))}%`,
        href: `/agents/${encodeURIComponent(a.agent_slug)}`,
        caption: `${name}: ${count(a.messages, "question", "questions")} and ${a.tokens.toLocaleString("en-US")} tokens in 7 days.`,
      };
    }),
    ...(nobody
      ? WAITING.map((a, i): StageNode => ({
          id: a.slug,
          label: a.name,
          agentSlug: a.slug,
          ...spots[i],
          size: "sm",
          state: "dim",
          href: `/agents/${a.slug}`,
          caption: `${a.name} has not been asked anything yet. Press to open it.`,
        }))
      : []),
    ...(rest.length > 0
      ? [
          {
            id: "rest",
            label: "All the others",
            glyph: `+${rest.length}`,
            ...spots[shown.length],
            size: "md",
            badge: `${Math.max(1, Math.round(restShare * 100))}%`,
            caption: `${count(rest.length, "more agent", "more agents")} together. Press to see everybody.`,
          } satisfies StageNode,
        ]
      : []),
  ];

  return (
    <Stage
      nodes={nodes}
      links={nodes.slice(1).map((n) => ({ from: n.id, to: "today" }))}
      rings={1}
      ariaLabel="Today's use in the middle, the busiest agents of the last seven days around it"
      caption={
        failed
          ? "The numbers could not be read. Try again below."
          : summary === null
            ? "Reading the numbers."
            : nobody
              ? "Nobody has asked anything in the last 7 days. Press an agent to be the first."
              : "The ring is today. Around it are the busiest agents of the last 7 days."
      }
      height="clamp(410px, 32vw, 450px)"
      onSelect={(id) => (id === "rest" ? onEveryone() : onDays())}
    >
      <div className="pointer-events-none absolute left-1/2 top-[45%] z-[3] rounded-full bg-[#0c0c12] shadow-[0_0_80px_-16px_var(--room)] [transform:translate(-50%,-50%)_scale(0.74)] sm:[transform:translate(-50%,-50%)]">
        <Ring
          bare
          size={150}
          value={g ? Math.min(100, g.percent) : null}
          label="Used today"
          hue={g?.state === "over" ? "red" : g?.state === "warn" ? "amber" : undefined}
          center={
            <span className="px-4 text-center">
              <span className="font-display block text-[42px] leading-none text-foreground tabular-nums">
                {today ? (g ? `${g.percent}%` : compactNumber(today.tokens)) : "..."}
              </span>
              <span className="mt-1 block text-[13px] leading-tight text-muted">
                {today ? (g ? "of today's limit" : "tokens today") : failed ? "not known" : "counting"}
              </span>
            </span>
          }
        />
      </div>
    </Stage>
  );
}
