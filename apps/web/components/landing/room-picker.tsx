"use client";

// "Look inside": the rooms of the app as a list, and one large lit panel for
// the room that is pointed at, focused or tapped. While the section is on
// screen the chosen room also lights the whole page (<html data-room>, the
// same switch <Room> uses). It never changes by itself.
//
// Pattern: ONE vertical tab list (roving tab stop). Arrow keys move and select,
// Enter walks into the room. Pointing selects after a short pause so a
// diagonal move across the list does not flicker through every room.

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { RoomPreview } from "@/components/room/previews";
import { HUE_CLASS, ROOM_GROUPS, type RoomInfo } from "@/lib/rooms";
import { tapWords, useTouch } from "@/lib/touch";

import {
  PICKER_ROOMS,
  PICKER_TAGLINE,
  ROOM_EXAMPLES,
  pickerTitle,
  type PickerRoomId,
} from "./copy";
import { HUE_CLASSES, Icon, type Hue } from "./icons";
import { Reveal } from "./reveal";
import { SectionHeader } from "./section-header";
import styles from "./room-picker.module.css";

const START: PickerRoomId = "missions";
const HOVER_PAUSE_MS = 70;

function iconHue(room: RoomInfo): Hue {
  return room.hue === "accent" ? "blue" : room.hue;
}

const GROUPS = ROOM_GROUPS.map((g) => ({
  ...g,
  rooms: PICKER_ROOMS.filter((r) => r.group === g.id),
})).filter((g) => g.rooms.length > 0);

const ORDER = GROUPS.flatMap((g) => g.rooms);

export function RoomPicker() {
  const base = useId();
  const touch = useTouch();
  const sectionRef = useRef<HTMLElement>(null);
  const tabRefs = useRef(new Map<string, HTMLButtonElement>());
  const openRef = useRef<HTMLAnchorElement>(null);
  const pause = useRef<number | undefined>(undefined);
  const [selectedId, setSelectedId] = useState<string>(START);
  const [inView, setInView] = useState(false);

  const selected = ORDER.find((r) => r.id === selectedId) ?? ORDER[0];
  const hue = iconHue(selected);
  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = `${base}-panel`;

  // Is the section on screen? Only then does the picker light the page.
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      {
        rootMargin: "-25% 0px -25% 0px",
      },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The light of the whole page. Removed again when the section leaves the
  // screen and when the page is left.
  useEffect(() => {
    if (!inView) return;
    const root = document.documentElement;
    root.dataset.room = hue;
    return () => {
      if (root.dataset.room === hue) delete root.dataset.room;
    };
  }, [hue, inView]);

  useEffect(() => () => window.clearTimeout(pause.current), []);

  function select(id: string) {
    window.clearTimeout(pause.current);
    setSelectedId(id);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const at = ORDER.findIndex((r) => r.id === selectedId);
    let next = -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight")
      next = (at + 1) % ORDER.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft")
      next = (at - 1 + ORDER.length) % ORDER.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = ORDER.length - 1;
    else if (e.key === "Enter") {
      e.preventDefault();
      openRef.current?.click();
      return;
    }
    if (next < 0) return;
    e.preventDefault();
    const room = ORDER[next];
    select(room.id);
    tabRefs.current.get(room.id)?.focus();
  }

  const example = ROOM_EXAMPLES[selected.id as PickerRoomId];

  return (
    <section
      id="features"
      ref={sectionRef}
      className="mx-auto max-w-6xl scroll-mt-16 px-6 py-24"
    >
      <Reveal className="mb-12">
        <SectionHeader
          eyebrow="Look inside"
          hue="blue"
          title={pickerTitle()}
          tagline={touch ? tapWords(PICKER_TAGLINE) : PICKER_TAGLINE}
        />
      </Reveal>

      <Reveal
        delay={80}
        className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:items-start lg:gap-8"
      >
        <div
          role="tablist"
          aria-orientation="vertical"
          aria-label="The rooms of the app"
          onKeyDown={onKeyDown}
          className="flex flex-col gap-4 lg:gap-6"
        >
          {GROUPS.map((group) => (
            <div
              key={group.id}
              role="presentation"
              className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap lg:gap-1.5"
            >
              <p
                aria-hidden
                className="w-full px-1 text-xs text-muted lg:pb-0.5"
              >
                {group.label}
              </p>
              {group.rooms.map((room) => {
                const on = room.id === selectedId;
                const look = HUE_CLASSES[iconHue(room)];
                return (
                  <button
                    key={room.id}
                    ref={(el) => {
                      if (el) tabRefs.current.set(room.id, el);
                      else tabRefs.current.delete(room.id);
                    }}
                    id={tabId(room.id)}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    aria-controls={panelId}
                    tabIndex={on ? 0 : -1}
                    data-selected={on ? "true" : undefined}
                    onFocus={() => select(room.id)}
                    onClick={() => select(room.id)}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "mouse") return;
                      window.clearTimeout(pause.current);
                      pause.current = window.setTimeout(
                        () => setSelectedId(room.id),
                        HOVER_PAUSE_MS,
                      );
                    }}
                    onPointerLeave={() => window.clearTimeout(pause.current)}
                    className={`lit ${HUE_CLASS[room.hue]} inline-flex min-h-10 cursor-pointer items-center gap-2.5 px-3.5 py-2 text-[15px] font-medium text-foreground lg:w-full lg:px-4 lg:py-2 lg:text-base`}
                  >
                    <Icon
                      name={room.icon}
                      className={`h-4 w-4 shrink-0 lg:h-[18px] lg:w-[18px] ${look.icon}`}
                    />
                    {room.label}
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* One panel, fixed height, so the page never jumps when another room is chosen.
            On wide screens it stays in view while the list scrolls past. */}
        <div className="lg:sticky lg:top-24">
          <div
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId(selected.id)}
            className={`room-stage ${HUE_CLASS[selected.hue]} h-[30rem] sm:h-[28rem] md:h-[27.5rem]`}
          >
            <div
              key={selected.id}
              className="flex h-full flex-col gap-5 p-6 sm:p-8 md:flex-row md:items-center md:gap-8"
            >
              <div
                data-play={inView ? "" : undefined}
                className={`${styles.swapPicture} w-44 shrink-0 sm:w-56 md:order-2 md:w-[42%] md:max-w-[22rem]`}
              >
                <RoomPreview room={selected.id} className="h-auto w-full" />
              </div>

              <div
                className={`${styles.swap} flex min-h-0 flex-1 flex-col md:order-1 md:h-full md:justify-center`}
              >
                <h3 className="font-display text-3xl font-normal leading-[1.1] tracking-tight text-foreground sm:text-4xl">
                  <span className="block text-balance">{selected.title}</span>
                  {selected.soft ? <span className="room-ink block text-balance">{selected.soft}</span> : null}
                </h3>
                <p className="mt-4 max-w-[52ch] text-muted">
                  {selected.blurb}.
                </p>
                <p className="mt-2 flex max-w-[52ch] items-start gap-2 text-sm text-foreground/90">
                  <Icon
                    name="sparkle"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 room-ink"
                  />
                  <span className="text-pretty">{example}</span>
                </p>
                <Link
                  ref={openRef}
                  href={selected.href}
                  className="mt-auto inline-flex min-h-10 w-fit cursor-pointer items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background md:mt-6"
                >
                  Open {selected.label}
                  <Icon name="arrow-right" className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}
