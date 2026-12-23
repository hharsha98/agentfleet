"use client";

// The page frame every room uses: one hue, one lit background, one header,
// panels and sections. <Room> also makes the whole page feel lit: it writes the
// room's colour to <html data-room> (the background light follows it) and
// installs ONE pointer listener that feeds the pointer light on every .lit card.

import {
  useEffect,
  useId,
  useRef,
  type ElementType,
  type ReactNode,
} from "react";

import type { Hue } from "@/components/landing/icons";
import { HUE_CLASS, roomById, type RoomId } from "@/lib/rooms";

import { paintLit } from "./lit-light";
import { RoomContext, useRoom } from "./room-context";
import { TourButton, type TourStep } from "./tour";

export function Room({
  id,
  hue: ownHue,
  children,
  className = "",
}: {
  id: RoomId;
  /** Another colour than the room's own: an agent's page wears the agent's hue. */
  hue?: Hue;
  children: ReactNode;
  className?: string;
}) {
  const room = roomById(id);
  const hue = ownHue ?? room.hue;
  const ref = useRef<HTMLElement>(null);

  // The colour of the light behind the page.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.room = hue;
    return () => {
      if (root.dataset.room === hue) delete root.dataset.room;
    };
  }, [hue]);

  // One delegated listener for the pointer light on every .lit card inside.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!fine.matches) return;
    let raf = 0;
    let last: PointerEvent | null = null;
    function paint() {
      raf = 0;
      if (last) paintLit(last.target, last.clientX, last.clientY);
    }
    function onMove(e: PointerEvent) {
      last = e;
      if (!raf) raf = requestAnimationFrame(paint);
    }
    el.addEventListener("pointermove", onMove);
    return () => {
      el.removeEventListener("pointermove", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <RoomContext.Provider value={room}>
      <main
        ref={ref}
        className={`${HUE_CLASS[hue]} mx-auto w-full max-w-[1240px] flex-1 px-4 pb-24 pt-8 sm:px-6 sm:pt-12 lg:px-8 lg:pt-14 ${className}`}
      >
        {children}
      </main>
    </RoomContext.Provider>
  );
}

export function RoomHeader({
  title,
  soft,
  lead,
  actions,
  tour,
  align = "center",
  children,
}: {
  /** Defaults to the room's own title from lib/rooms.ts. */
  title?: string;
  soft?: string;
  lead: ReactNode;
  /** The main button first, at most one quiet one after it. */
  actions?: ReactNode;
  tour?: { id: string; steps: TourStep[] };
  /** "start" keeps the title in place when the part beside it changes its height. */
  align?: "center" | "start";
  /** The stage. Sits to the right from lg up and below on phones. */
  children?: ReactNode;
}) {
  const room = useRoom();
  const shownTitle = title ?? room?.title ?? "";
  const shownSoft = soft ?? (title === undefined ? room?.soft : undefined);

  const heading = (
    <h1 className="font-display text-[40px] font-normal leading-[1.02] tracking-[-0.018em] text-foreground [text-wrap:balance] sm:text-[52px] lg:text-[60px]">
      {shownTitle}
      {shownSoft ? <span className="room-ink mt-1 block">{shownSoft}</span> : null}
    </h1>
  );
  const buttons =
    actions || tour ? (
      <div className="mt-7 flex flex-wrap items-center gap-3">
        {actions}
        {tour ? <TourButton id={tour.id} steps={tour.steps} /> : null}
      </div>
    ) : null;

  // Without a stage the text moves beside the title on wide screens, so the
  // work below starts higher and no half of the header stays empty.
  if (!children) {
    return (
      <header className="room-rise grid gap-x-12 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">{heading}</div>
        <div className="lg:col-span-5 lg:pb-1">
          <p className="mt-5 max-w-[60ch] text-base leading-relaxed text-muted lg:mt-0">{lead}</p>
          {buttons ? <div className="lg:-mt-2">{buttons}</div> : null}
        </div>
      </header>
    );
  }

  return (
    <header className={`grid gap-10 lg:grid-cols-12 lg:gap-12 ${align === "center" ? "items-center" : "items-start"}`}>
      <div className={`room-rise lg:col-span-5 ${align === "start" ? "lg:pt-10" : ""}`}>
        {heading}
        <p className="mt-5 max-w-[60ch] text-base leading-relaxed text-muted">{lead}</p>
        {buttons}
      </div>
      <div className="room-rise min-w-0 lg:col-span-7" style={{ "--d": "80ms" } as React.CSSProperties}>
        {children}
      </div>
    </header>
  );
}

/** A solid panel with one title row. Inside it, separate things with space and hairlines. */
export function RoomPanel({
  title,
  hint,
  action,
  children,
  className = "",
  as,
}: {
  title?: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "aside";
}) {
  const Tag: ElementType = as ?? "section";
  const titleId = useId();
  return (
    <Tag
      aria-labelledby={title ? titleId : undefined}
      className={`room-panel p-5 sm:p-6 ${className}`}
    >
      {title || action ? (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-56">
            {title ? (
              <h2 id={titleId} className="text-base font-medium text-foreground">
                {title}
              </h2>
            ) : null}
            {hint ? <p className="mt-1 text-[13px] leading-snug text-muted">{hint}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </Tag>
  );
}

/** A heading with a one-line hint and content that sits on the page, in no box. */
export function RoomSection({
  title,
  hint,
  action,
  children,
  className = "",
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={`mt-14 sm:mt-16 ${className}`}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 id={titleId} className="text-xl font-medium tracking-tight text-foreground">
            {title}
          </h2>
          {hint ? <p className="mt-1 max-w-[60ch] text-sm leading-snug text-muted">{hint}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}
