// A small picture of the real mission board (components/mission/board-lanes.tsx):
// a strip for the step that waits for you, then three lanes called "Up next",
// "Working now" and "Done", one card in each. Words match the real board.
// The cards here are plain markup, not the live components, and the picture
// says "Example board".

import { AgentGlyph } from "@/components/agent-visual";

import { HUE_CLASSES, Icon, type Hue } from "./icons";

type Card = {
  slug: string;
  name: string;
  hue: Hue;
  step: number;
  title: string;
  state: string;
  badge?: string;
  working?: boolean;
  ok?: boolean;
};

const LANES: { label: string; dot: string; cards: Card[] }[] = [
  {
    label: "Up next",
    dot: "bg-white/40",
    cards: [
      {
        slug: "creative-writer",
        name: "Creative Writer",
        hue: "violet",
        step: 3,
        title: "Write the summary",
        state: "Waiting for your OK",
        badge: "Needs your OK",
      },
    ],
  },
  {
    label: "Working now",
    dot: "bg-hue-blue",
    cards: [
      {
        slug: "web-navigator",
        name: "Web Navigator",
        hue: "cyan",
        step: 2,
        title: "Compare the three plans",
        state: "Reading three web pages",
        working: true,
      },
    ],
  },
  {
    label: "Done",
    dot: "bg-hue-green",
    cards: [
      {
        slug: "deep-research",
        name: "Deep Research",
        hue: "blue",
        step: 1,
        title: "Find the main players",
        state: "Took 14 seconds",
        ok: true,
      },
    ],
  },
];

function StepCard({ card }: { card: Card }) {
  return (
    <div
      className={`rounded-xl border bg-surface-2 p-3 ${
        card.working ? "border-hue-blue/50" : card.badge ? "border-hue-amber/50" : "border-hairline"
      }`}
    >
      <div className="flex items-center gap-2">
        <AgentGlyph slug={card.slug} name={card.name} size="md" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className={`text-xs font-medium ${HUE_CLASSES[card.hue].icon}`}>{card.name}</p>
          <p className="text-xs text-muted">Step {card.step}</p>
        </div>
      </div>
      <p className="mt-2 text-[13px] leading-snug text-foreground">{card.title}</p>
      <p className="mt-1 flex items-center gap-1.5 text-xs leading-snug text-muted">
        {card.working ? (
          <span aria-hidden className="animate-spin-slow h-2.5 w-2.5 shrink-0 rounded-full border border-hue-blue/40 border-t-hue-blue" />
        ) : null}
        {card.ok ? <Icon name="check" className="h-3 w-3 shrink-0 text-hue-green" /> : null}
        {card.state}
      </p>
      {card.badge ? (
        <span className="mt-2 inline-block rounded-full border border-hue-amber/40 bg-hue-amber/15 px-2 py-1 text-xs font-medium leading-none text-warn-soft">
          {card.badge}
        </span>
      ) : null}
    </div>
  );
}

export function BoardExample() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-hairline bg-surface-1 p-4">
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline pb-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-hue-violet/30 bg-hue-violet/10">
          <Icon name="rocket" className="h-3 w-3 text-hue-violet" />
        </span>
        <p className="min-w-0 flex-1 basis-40 text-xs text-foreground/80">
          Research and write a competitive analysis report
        </p>
        <span className="shrink-0 rounded-full border border-hairline px-2 py-0.5 text-xs text-muted">
          Example board
        </span>
      </div>

      <p className="flex items-center gap-2 rounded-xl border border-hue-amber/40 bg-hue-amber/[0.07] px-3 py-2 text-xs text-foreground/90">
        <Icon name="pause" className="h-3.5 w-3.5 shrink-0 text-hue-amber" />
        Step 3 is waiting for your OK
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {LANES.map((lane) => (
          <section key={lane.label} aria-label={`${lane.label}, ${lane.cards.length}`} className="rounded-xl bg-white/[0.025] p-2">
            <div className="flex items-center gap-2 px-1 pb-2 pt-0.5">
              <span aria-hidden className={`h-2 w-2 rounded-full ${lane.dot}`} />
              <h4 className="text-xs font-medium text-foreground">{lane.label}</h4>
              <span className="ml-auto text-xs tabular-nums text-muted">{lane.cards.length}</span>
            </div>
            {lane.cards.map((card) => (
              <StepCard key={card.step} card={card} />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
