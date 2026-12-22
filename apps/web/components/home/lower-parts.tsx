"use client";

// The parts of Home under the map: the "Right now" strip, the rooms you have
// explored so far, four ways to try the app in half a minute, and "Pick up
// where you left off".

import Link from "next/link";
import { useEffect, useState } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import { LinkButton } from "@/components/kit";
import { LitLink, RoomPreview, RoomSection } from "@/components/room";
import type { RoomId } from "@/lib/rooms";
import { HUE_CLASS, roomById } from "@/lib/rooms";
import type { TrailKind } from "@/lib/trail";

import { MAP_ROOM_IDS, timeAgo, type Explored, type PickUpItem, type RightNowItem } from "./logic";

// -- Right now ------------------------------------------------------------------------------------------

export function RightNow({ items }: { items: RightNowItem[] }) {
  if (items.length === 0) return null;
  return (
    <ul
      aria-label="Right now"
      data-tour="now"
      className="mt-5 flex list-none flex-wrap justify-center gap-x-2 gap-y-2 p-0"
    >
      {items.map((it) => (
        <li key={it.key}>
          <Link
            href={it.href}
            className="kit-t kit-focus kit-press inline-flex min-h-10 items-center gap-2.5 rounded-full border border-white/[0.12] bg-white/[0.03] px-4 text-[13px] text-foreground hover:border-white/25 hover:bg-white/[0.07]"
          >
            <span
              aria-hidden
              className={`h-2 w-2 rounded-full ${it.tone === "waiting" ? "bg-hue-amber" : "bg-hue-green"}`}
            />
            {it.text}
            <Icon name="chevron-right" className="h-3.5 w-3.5 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

// -- Rooms you have explored ----------------------------------------------------------------------------

/** Thirteen little lights, one per room. A room lights up once you have been inside. */
export function RoomsExplored({ explored }: { explored: Explored }) {
  const { seen, headline, next } = explored;
  const nextRoom = next ? roomById(next.id) : null;
  return (
    <section
      aria-label="Rooms you have explored"
      data-tour="explored"
      className={`${nextRoom ? HUE_CLASS[nextRoom.hue] : "room-hue-accent"} room-panel mt-8 p-5 sm:p-6`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="min-w-0">
          <h2 className="font-display text-[28px] font-normal leading-tight text-foreground">{headline}</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {nextRoom ? (
              <>
                {seen.length === 0 ? "A good first stop: " : "Next stop: "}
                <span className="room-ink font-medium">{nextRoom.label}</span>. {next?.teaser}
              </>
            ) : (
              "Nobody knows the fleet better now. Time to build an agent of your own."
            )}
          </p>
        </div>
        <LinkButton
          href={nextRoom ? nextRoom.href : "/agents?new=1"}
          variant="secondary"
          iconRight="arrow-right"
          className="shrink-0 justify-center"
        >
          {nextRoom ? `Go to ${nextRoom.label}` : "Build an agent"}
        </LinkButton>
      </div>
      <ul className="mt-5 grid list-none grid-cols-7 gap-x-1 gap-y-3 p-0 lg:grid-cols-13">
        {MAP_ROOM_IDS.map((id) => {
          const room = roomById(id);
          const lit = seen.includes(id);
          return (
            <li key={id} className={`${HUE_CLASS[room.hue]} min-w-0`}>
              <Link
                href={room.href}
                title={room.label}
                aria-label={`${room.label}, ${lit ? "explored" : "not explored yet"}`}
                className="group kit-focus kit-press flex cursor-pointer flex-col items-center gap-2 rounded-xl py-1"
              >
                <span
                  aria-hidden
                  className={`kit-t flex h-10 w-10 items-center justify-center rounded-xl ${
                    lit ? "stage-tile" : "border border-dashed border-white/20 text-muted group-hover:border-white/45 group-hover:text-foreground"
                  }`}
                >
                  <span className={`h-[18px] w-[18px] ${lit ? "room-ink" : ""}`}>
                    <Icon name={room.icon} className="block h-full w-full" />
                  </span>
                </span>
                <span className={`kit-t hidden text-[12px] leading-tight sm:block ${lit ? "text-foreground" : "text-muted group-hover:text-foreground"}`}>
                  {room.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// -- Try it in 30 seconds -----------------------------------------------------------------------------

type TryCard = { room: RoomId; title: string; body: string; href: string };

const TRY_CARDS: readonly TryCard[] = [
  {
    room: "missions",
    title: "Watch a team of agents work",
    body: "A recorded mission plays out step by step: a planner splits the goal and agents take the parts.",
    href: "/missions?demo=1",
  },
  {
    room: "agents",
    title: "Design a system by clicking",
    body: "The System Architect turns a few choices into a diagram you can read.",
    href: "/agents/system-architect",
  },
  {
    room: "guardrails",
    title: "Trick an agent",
    body: "Paste something sneaky and see what the safety checks catch.",
    href: "/guardrails",
  },
  {
    room: "documents",
    title: "Ask your documents",
    body: "Agents answer from the files you give them, and show you where the answer came from.",
    href: "/documents",
  },
];

export function TryCards() {
  return (
    <RoomSection title="Try it in 30 seconds" hint="Four ways in. Each one works with a single click." className="mt-16 sm:mt-20">
      <ul data-tour="try" className="grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
        {TRY_CARDS.map((c, i) => {
          const room = roomById(c.room);
          return (
            <li key={c.href} className="room-rise min-w-0" style={{ "--d": `${i * 40}ms` } as React.CSSProperties}>
              <LitLink
                href={c.href}
                hue={room.hue}
                className="group flex h-full flex-col overflow-hidden rounded-2xl"
              >
                <span className="relative block border-b border-white/[0.07] bg-black/20 px-6 pb-3 pt-5">
                  <RoomPreview room={c.room} className="mx-auto block h-auto w-full max-w-[200px]" />
                </span>
                <span className="flex flex-1 flex-col p-5">
                  <span className="text-base font-medium leading-snug text-foreground">{c.title}</span>
                  <span className="mt-1.5 text-[13px] leading-relaxed text-muted">{c.body}</span>
                  <span className="room-ink mt-4 inline-flex items-center gap-1.5 pt-1 text-sm font-medium">
                    Try it
                    <Icon
                      name="arrow-right"
                      className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transition-none"
                    />
                  </span>
                </span>
              </LitLink>
            </li>
          );
        })}
      </ul>
    </RoomSection>
  );
}

// -- Pick up where you left off ------------------------------------------------------------------------

const KIND_LOOK: Record<TrailKind, { icon: IconName; hue: "violet" | "blue" | "amber" | "cyan" | "green" }> = {
  mission: { icon: "rocket", hue: "violet" },
  chat: { icon: "chat", hue: "blue" },
  agent: { icon: "sparkle", hue: "amber" },
  workflow: { icon: "workflow", hue: "cyan" },
  document: { icon: "file-text", hue: "green" },
};
const TONE_DOT: Record<PickUpItem["tone"], string> = {
  waiting: "bg-hue-amber",
  working: "bg-hue-blue",
  done: "bg-hue-green",
  failed: "bg-hue-red",
  quiet: "bg-white/40",
};

/** `own`: things this visitor did. Otherwise the newest things of the whole workspace, and it says so. */
export function PickUp({ items, own }: { items: PickUpItem[]; own: boolean }) {
  // "Now" is read after the page is on screen, so the server and the browser agree.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock may only be read in the browser
    setNow(Date.now());
  }, []);
  if (items.length === 0) return null;
  return (
    <RoomSection
      title={own ? "Pick up where you left off" : "Latest in this workspace"}
      hint={own ? "What you did last, remembered in this browser." : "The newest missions and questions, from everyone who works here."}
      className="mt-16 sm:mt-20"
    >
      <ul className="grid list-none grid-cols-1 gap-3 p-0 md:grid-cols-3">
        {items.map((it) => {
          const look = KIND_LOOK[it.kind];
          return (
            <li key={it.key} className="min-w-0">
              <LitLink href={it.href} hue={look.hue} className="flex h-full min-h-[92px] items-start gap-3.5 rounded-xl p-4">
                <span
                  aria-hidden
                  className="stage-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ "--node": `var(--hue-${look.hue})` } as React.CSSProperties}
                >
                  <Icon name={look.icon} className="h-[18px] w-[18px] text-[color-mix(in_oklab,var(--node)_55%,white)]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm font-medium leading-snug text-foreground">{it.title}</span>
                  <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${TONE_DOT[it.tone]}`} />
                      {it.state}
                    </span>
                    {now ? <span>{timeAgo(it.at, now)}</span> : null}
                  </span>
                </span>
              </LitLink>
            </li>
          );
        })}
      </ul>
    </RoomSection>
  );
}
