"use client";

// What a visitor sees at a wrong address, for an agent that does not exist, or
// when a room breaks: plain words about what happened, and a map of real
// places to go. Never a dead end.

import { Button, LinkButton } from "@/components/kit";
import type { Hue, IconName } from "@/components/landing/icons";
import { orbit, RoomHeader, Stage } from "@/components/room";
import { ROOMS, type RoomId } from "@/lib/rooms";

export type Place = { id: string; label: string; href: string; caption: string; icon?: IconName; hue?: Hue; agentSlug?: string };

const MAP: RoomId[] = ["home", "agents", "missions", "documents", "lab", "chat"];

/** Six rooms worth opening from anywhere. */
export const ROOM_PLACES: Place[] = MAP.flatMap((id) => {
  const r = ROOMS.find((x) => x.id === id);
  if (!r) return [];
  return [{ id, label: r.label, href: r.href, caption: `${r.blurb}.`, icon: r.icon, hue: r.hue === "accent" ? undefined : r.hue }];
});

export function Lost({
  title,
  soft,
  lead,
  caption = "Press a tile to go there.",
  places = ROOM_PLACES,
  broken = false,
  onRetry,
  actions = [],
}: {
  title: string;
  soft: string;
  lead: string;
  caption?: string;
  places?: Place[];
  /** Something failed, so trying again is the first thing to offer. */
  broken?: boolean;
  /** Without it, "Try again" loads the page again. */
  onRetry?: () => void;
  actions?: { label: string; href: string }[];
}) {
  // A little above the middle: the lowest name stays clear of the caption bar.
  const spots = orbit(places.length, { cy: 45, rx: 37, ry: 31 });
  return (
    <RoomHeader
      title={title}
      soft={soft}
      lead={lead}
      actions={
        <>
          {broken ? (
            <Button icon="refresh" onClick={() => (onRetry ? onRetry() : window.location.reload())}>
              Try again
            </Button>
          ) : null}
          {actions.map((a, i) => (
            <LinkButton key={a.href} href={a.href} variant={i === 0 && !broken ? "primary" : "secondary"}>
              {a.label}
            </LinkButton>
          ))}
        </>
      }
    >
      <Stage
        ariaLabel="Places you can go from here"
        caption={caption}
        rings={2}
        height="clamp(360px, 36vw, 440px)"
        nodes={[
          {
            id: "here",
            label: "You are here",
            glyph: "?",
            x: 50,
            y: 45,
            size: "lg",
            state: broken ? "failed" : "idle",
            caption: broken ? "This room stopped working. The others are fine." : "This address leads nowhere.",
          },
          ...places.map((p, i) => ({ ...p, ...spots[i], size: "md" as const })),
        ]}
        links={places.map((p) => ({ from: "here", to: p.id }))}
      />
    </RoomHeader>
  );
}
