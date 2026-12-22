"use client";

// Home: the question field, the map of the fleet, then a few real things to
// try. The order follows the ten-second rule: ask, look, click.

import { TourButton, Room, type TourStep } from "@/components/room";
import type { FinderAgent } from "@/lib/agent-finder";
import { useTrail } from "@/lib/trail";

import { AskBox } from "./ask-box";
import { FleetMap } from "./fleet-map";
import { countWaiting, exploredRooms, ownItems, rightNowItems, workspaceItems } from "./logic";
import { PickUp, RightNow, RoomsExplored, TryCards } from "./lower-parts";
import { useHomeData } from "./use-home-data";

const TOUR: TourStep[] = [
  {
    target: "ask",
    title: "Say what you need",
    body: "Type a job in your own words. The fleet suggests the agents that fit, and Enter opens the best one with your words already in.",
  },
  {
    target: "map",
    title: "The whole fleet on one map",
    body: "Every tile is a room. Point at one to see which rooms it works with, and click to go in.",
  },
  {
    target: "explored",
    title: "Your little map of discoveries",
    body: "Every room you visit lights up here, and there is always a next one worth a look.",
  },
  {
    target: "try",
    title: "Try something in 30 seconds",
    body: "Four ready-made starting points. Each one works with a single click.",
  },
  {
    target: "now",
    title: "What is going on right now",
    body: "How many agents are ready, whether a mission waits for you, and how much of today's shared allowance is used.",
  },
];

export function HomeClient({ agents }: { agents: FinderAgent[] }) {
  const data = useHomeData();
  const waiting = data.runs ? countWaiting(data.runs) : null;
  const strip = rightNowItems({ agentCount: agents.length, waiting, percent: data.percent });
  const trail = useTrail();
  // An agent that was deleted since is nothing to go back to.
  const mine = trail.items.filter((t) => t.kind !== "agent" || agents.some((a) => a.slug === t.id));
  const own = ownItems(mine, data.runs ?? []);

  return (
    <Room id="home">
      <header className="room-rise mx-auto max-w-[860px] text-center">
        <h1 className="font-display text-[44px] font-normal leading-[1.02] tracking-[-0.018em] text-foreground [text-wrap:balance] sm:text-[64px] lg:text-[76px]">
          What should the fleet do today?
        </h1>
        <p className="mx-auto mt-5 max-w-[52ch] text-base leading-relaxed text-muted sm:text-lg">
          Say it in your own words. The right agents step forward.
        </p>
      </header>

      <div className="room-rise mt-9 sm:mt-11" style={{ "--d": "80ms" } as React.CSSProperties}>
        <AskBox agents={agents} />
        <div className="mt-6 flex justify-center">
          <TourButton id="home" steps={TOUR} />
        </div>
      </div>

      <section aria-label="The fleet" className="room-rise mt-14 sm:mt-16" style={{ "--d": "160ms" } as React.CSSProperties}>
        <FleetMap />
        <RightNow items={strip} />
        <RoomsExplored explored={exploredRooms(trail.rooms)} />
      </section>

      {/* Your own things come first; other people's news waits at the end. */}
      {own.length > 0 ? <PickUp items={own} own /> : null}
      <TryCards />
      {own.length === 0 ? <PickUp items={workspaceItems(data.runs ?? [], data.chats ?? [])} own={false} /> : null}
    </Room>
  );
}
