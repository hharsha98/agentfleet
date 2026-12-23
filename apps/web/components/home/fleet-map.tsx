"use client";

// The map of the fleet: the logo in the middle, the thirteen rooms as glowing
// tiles on two rings. Point at a room and the rooms it works with light up and
// the rest fade; the caption says what the room is for. Click opens it.
// On a phone the rings turn into three sideways rows, one per group.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { RoomPreview, Stage, orbit, type StageLink, type StageNode } from "@/components/room";
import { HUE_CLASS, roomById, ROOMS } from "@/lib/rooms";

import styles from "./fleet-map.module.css";
import { MAP_CAPTIONS, MAP_GROUPS, RESTING_LINKS, isMapRoom, relatedRooms, type MapRoomId } from "./logic";

const HUB = "fleet";
const IDLE_CAPTION = "Point at a room to see what it is for and which rooms it works with. Click to open it.";

// One ring per group, innermost first, drawn as ellipses in percent of the
// picture. The stage's own rings are fixed to another shape, so the map draws
// its own and labels each one.
const RINGS = [
  { group: MAP_GROUPS[0], rx: 17, ry: 21, startDeg: -60 },
  { group: MAP_GROUPS[1], rx: 30, ry: 33, startDeg: -50 },
  { group: MAP_GROUPS[2], rx: 41, ry: 40, startDeg: -20 },
] as const;

function Rings() {
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none">
      {RINGS.map((r, i) => (
        <ellipse
          key={r.group.id}
          cx={50}
          cy={50}
          rx={r.rx}
          ry={r.ry}
          stroke="rgb(255 255 255 / 0.1)"
          strokeDasharray={i === RINGS.length - 1 ? undefined : "2 7"}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function buildNodes(related: Set<MapRoomId> | null, focus: MapRoomId | null, small: boolean): StageNode[] {
  const tiles: StageNode[] = RINGS.flatMap((ring) => {
    const spots = orbit(ring.group.rooms.length, { rx: ring.rx, ry: ring.ry, startDeg: ring.startDeg });
    return ring.group.rooms.map((id, i): StageNode => {
      const room = roomById(id);
      const lit = related === null || id === focus || related.has(id);
      return {
        id,
        label: room.label,
        icon: room.icon,
        hue: room.hue === "accent" ? "blue" : room.hue,
        x: spots[i].x,
        y: spots[i].y,
        size: small ? "sm" : "md",
        state: lit ? "idle" : "dim",
        caption: MAP_CAPTIONS[id],
        href: room.href,
      };
    });
  });
  return [
    {
      id: HUB,
      label: "Your fleet",
      icon: "fleet",
      x: 50,
      y: 50,
      size: "lg",
      state: related === null ? "idle" : "dim",
      caption: "Your fleet. Every room around it is a different way to put the agents to work.",
    },
    ...tiles,
  ];
}

function buildLinks(focus: MapRoomId | null, related: MapRoomId[]): StageLink[] {
  if (focus) {
    // The pointed-at room reaches every room it works with.
    return related.map((to) => ({ from: focus, to, state: "done" as const, bend: 8 }));
  }
  return RESTING_LINKS.map(([from, to]) => ({ from, to, state: "idle" as const, bend: 8 }));
}

function PhoneRows() {
  return (
    <div className="space-y-6 lg:hidden" data-testid="fleet-rows">
      {MAP_GROUPS.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <h3 className="mb-3 px-1 text-sm font-medium text-muted">{g.label}</h3>
          <ul className="room-noscrollbar -mx-4 my-0 flex list-none snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2">
            {g.rooms.map((id) => {
              const room = roomById(id);
              return (
                <li key={id} className="shrink-0 snap-start">
                  <Link
                    href={room.href}
                    className={`lit ${HUE_CLASS[room.hue]} flex min-h-[190px] w-[176px] flex-col items-start gap-3 rounded-2xl p-3.5`}
                  >
                    <RoomPreview room={id} className="h-auto w-full" />
                    <span>
                      <span className="block text-[15px] font-medium text-foreground">{room.label}</span>
                      <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted">{room.blurb}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function FleetMap() {
  const [focus, setFocus] = useState<MapRoomId | null>(null);
  // Below about 1100 px the tiles are one size smaller, so none touches another.
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 1279px)");
    const update = () => setSmall(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);

  const related = useMemo(() => (focus ? relatedRooms(focus) : []), [focus]);
  const nodes = useMemo(() => buildNodes(focus ? new Set(related) : null, focus, small), [focus, related, small]);
  const links = useMemo(() => buildLinks(focus, related), [focus, related]);

  // The stage keeps its own hover for the caption; this only reads which tile
  // is under the pointer (or has the keyboard) so the others can fade.
  function roomUnder(target: EventTarget | null): MapRoomId | null {
    if (!(target instanceof Element)) return null;
    const tile = target.closest<HTMLElement>("a[aria-label]");
    const label = tile?.getAttribute("aria-label");
    const room = ROOMS.find((r) => r.label === label);
    return room && isMapRoom(room.id) ? room.id : null;
  }

  return (
    <div data-tour="map" data-testid="fleet-map" className={styles.map}>
      <div
        className="hidden lg:block"
        onPointerOver={(e) => setFocus(roomUnder(e.target))}
        onPointerLeave={() => setFocus(null)}
        onFocus={(e) => setFocus(roomUnder(e.target))}
        onBlur={() => setFocus(null)}
      >
        <Stage
          nodes={nodes}
          links={links}
          ariaLabel="The fleet: thirteen rooms around the logo"
          caption={IDLE_CAPTION}
          height="clamp(560px, 54vw, 680px)"
        >
          <Rings />
        </Stage>
        <p className="mt-3 text-center text-[13px] text-muted">
          Inner ring: put agents to work. Middle ring: build your fleet. Outer ring: check and trust.
        </p>
      </div>
      <PhoneRows />
    </div>
  );
}
