import Link from "next/link";
import type { ReactNode } from "react";

import { Icon, IconTile, type Hue, type IconName } from "./icons";
import { Reveal } from "./reveal";

// --- Product vignettes: small, hand-built faux-UI, no screenshots -------

function ChatVignette() {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-hairline bg-surface-1 p-3">
      <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
        <span className="rounded border border-hairline bg-surface-2 px-1.5 py-0.5">
          web_search()
        </span>
        <span className="rounded border border-hairline bg-surface-2 px-1.5 py-0.5">
          search_documents()
        </span>
        <span className="ml-auto font-sans text-[10px]">Example</span>
      </div>
      <div className="ml-auto max-w-[75%] rounded-md rounded-tr-sm bg-accent/15 px-2.5 py-1.5 text-xs text-foreground/80">
        Plan a 90-day agent portfolio
      </div>
      <div className="max-w-[80%] rounded-md rounded-tl-sm border border-hairline bg-surface-2 px-2.5 py-1.5 text-xs text-foreground/70">
        Drafting 3 portfolio agents
        <span
          aria-hidden
          className="ml-0.5 inline-block h-3 w-[2px] translate-y-0.5 animate-blink-caret bg-accent align-middle"
        />
      </div>
    </div>
  );
}

function MissionBoardVignette() {
  const columns: { label: string; tone: string; cards: number }[] = [
    { label: "Backlog", tone: "bg-muted/40", cards: 1 },
    { label: "Doing", tone: "bg-hue-amber/70", cards: 1 },
    { label: "Done", tone: "bg-hue-green/70", cards: 1 },
  ];

  return (
    <div className="relative grid grid-cols-3 gap-2 rounded-lg border border-hairline bg-surface-1 p-3">
      {columns.map((col) => (
        <div key={col.label} className="flex flex-col gap-1.5">
          <span className="text-[10px] font-medium text-muted">
            {col.label}
          </span>
          <div className="flex h-9 flex-col justify-end gap-1 rounded-md border border-dashed border-hairline bg-surface-1 p-1.5">
            <span className="h-1.5 w-3/4 rounded-full bg-hairline" />
          </div>
        </div>
      ))}
      {/* One card slowly migrates Backlog -> Doing -> Done, looping. */}
      <div className="pointer-events-none absolute inset-3 grid grid-cols-3 gap-2">
        <div className="animate-slide-card flex h-9 w-full flex-col gap-1 rounded-md border border-hairline bg-surface-2 p-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-hue-amber/70" />
          <span className="h-1.5 w-3/4 rounded-full bg-hairline" />
          <span className="h-1.5 w-1/2 rounded-full bg-hairline" />
        </div>
      </div>
    </div>
  );
}

function SparklineVignette() {
  // Smooth-ish path baked as static points. Purely decorative: it has no
  // axes and carries no data. The only number beside it (p95 94 ms) is from
  // docs/LOAD_TEST.md (k6, list endpoints, local hardware).
  const points = "0,28 14,22 28,24 42,12 56,16 70,6 84,10 98,2 112,8";
  return (
    <div className="flex items-center gap-4 rounded-lg border border-hairline bg-surface-1 p-3">
      <svg viewBox="0 0 112 30" className="h-10 w-28 shrink-0" aria-hidden>
        <defs>
          <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polyline
          points={`${points} 112,30 0,30`}
          fill="url(#spark-fill)"
          stroke="none"
        />
        <polyline
          points={points}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={100}
          className="animate-dash-draw-once"
        />
      </svg>
      <div className="flex flex-col gap-0.5 text-xs">
        <span className="tabular-nums text-foreground/80">p95 94 ms</span>
        <span className="text-muted">list endpoints, k6 load test</span>
      </div>
    </div>
  );
}

type Feature = {
  icon: IconName;
  hue: Hue;
  label: string;
  title: string;
  description: string;
  span: string;
  href: string;
  vignette?: ReactNode;
};

const FEATURES: Feature[] = [
  {
    icon: "chat",
    hue: "blue",
    label: "Chat",
    title: "Multi-agent chat",
    description:
      "Streaming responses with live tool calls across your whole fleet.",
    span: "lg:col-span-2",
    href: "/chat",
    vignette: <ChatVignette />,
  },
  {
    icon: "workflow",
    hue: "violet",
    label: "Orchestration",
    title: "Goal orchestration",
    description:
      "Turn a goal into a Kanban DAG with human-in-the-loop checkpoints.",
    span: "lg:col-span-1",
    href: "/missions",
    vignette: <MissionBoardVignette />,
  },
  {
    icon: "database",
    hue: "cyan",
    label: "Retrieval",
    title: "Document intelligence",
    description:
      "Local pgvector search grounds every agent in your own docs.",
    span: "lg:col-span-1",
    href: "/documents",
  },
  {
    icon: "blocks",
    hue: "amber",
    label: "Builder",
    title: "Runtime agent builder",
    description:
      "Compose new agents at runtime and wire in external MCP tools.",
    span: "lg:col-span-1",
    href: "/agents",
  },
  {
    icon: "rocket",
    hue: "green",
    label: "Publish",
    title: "Publish",
    description:
      "Ship an agent behind an API key, or expose your fleet as an MCP server.",
    span: "lg:col-span-1",
    href: "/templates",
  },
  {
    icon: "activity",
    hue: "red",
    label: "Observability",
    title: "Live observability",
    description:
      "Every run shows its steps live, each tool call with its real elapsed time. Self-hosting? Add two Langfuse keys and every call is traced there too (off on this public demo).",
    span: "lg:col-span-3",
    href: "/usage",
    vignette: <SparklineVignette />,
  },
];

export function FeatureGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {FEATURES.map((feature, i) => (
        <Reveal key={feature.title} delay={i * 80} className={feature.span}>
          <Link
            href={feature.href}
            className="af-hover-nav group relative flex h-full cursor-pointer flex-col justify-between gap-5 rounded-xl border border-hairline p-6 hover:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon
              name="arrow-right"
              className="absolute right-5 top-5 h-4 w-4 text-muted opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            />
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <IconTile icon={feature.icon} hue={feature.hue} />
                <span className="text-xs font-medium text-muted">
                  {feature.label}
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <h3 className="font-medium tracking-tight text-foreground">
                  {feature.title}
                </h3>
                <p className="text-sm text-muted">{feature.description}</p>
              </div>
            </div>
            {feature.vignette}
          </Link>
        </Reveal>
      ))}
    </div>
  );
}
