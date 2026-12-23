"use client";

// Navigation menus for the app header. ExploreMenu is the wide panel on
// desktop (three groups plus a live picture of the room you point at);
// PhoneMenu is the full-height sheet on phones. Both list the same rooms from
// lib/rooms.ts, and both close on navigation, Escape and outside clicks.

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { IconButton } from "@/components/kit/buttons";
import { Kbd } from "@/components/kit/kbd";
import { trapTarget } from "@/components/kit/kit-logic";
import { paletteOpen } from "@/components/kit/palette-open";
import { Icon } from "@/components/landing/icons";
import { HUE_CLASS, ROOMS, ROOM_GROUPS, roomByHref, type RoomInfo } from "@/lib/rooms";

import { paintLit } from "./lit-light";
import { RoomPreview } from "./previews";

function RoomTile({ room, size = "md" }: { room: RoomInfo; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={`stage-tile ${HUE_CLASS[room.hue]} flex shrink-0 items-center justify-center ${
        size === "lg" ? "h-10 w-10" : "h-9 w-9"
      }`}
      style={{ borderRadius: 11 }}
    >
      <span className="room-ink h-[18px] w-[18px]">
        <Icon name={room.icon} className="block h-full w-full" />
      </span>
    </span>
  );
}

function isCurrent(pathname: string, room: RoomInfo) {
  return roomByHref(pathname)?.id === room.id;
}

const GROUPS = ROOM_GROUPS.map((g) => ({ ...g, rooms: ROOMS.filter((r) => r.group === g.id) }));
const CHANGELOG = ROOMS.find((r) => r.id === "changelog")!;

export function ExploreMenu({
  pathname,
  onSearch,
}: {
  pathname: string;
  onSearch: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(pathname);
  const current = roomByHref(pathname);
  const [preview, setPreview] = useState<string | null>(null);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);

  // Close on navigation (state adjusted during render, like the old menu).
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    setOpen(false);
  }

  const shown = ROOMS.find((r) => r.id === (preview ?? current?.id ?? "chat")) ?? ROOMS[1];

  function focusables(): HTMLElement[] {
    return Array.from(panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
  }

  function closeAndRestore() {
    setOpen(false);
    setPreview(null);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const list = Array.from(panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? []);
    (list.find((el) => el.getAttribute("aria-current") === "page") ?? list[0])?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      if (!open) return;
      e.stopPropagation();
      e.preventDefault();
      closeAndRestore();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      const list = focusables();
      const at = list.findIndex((el) => el === document.activeElement);
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const next = at === -1 ? (delta > 0 ? 0 : list.length - 1) : (at + delta + list.length) % list.length;
      list[next]?.focus();
      return;
    }
    if (open && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      const list = focusables();
      (e.key === "Home" ? list[0] : list[list.length - 1])?.focus();
    }
  }

  return (
    <div
      ref={wrapRef}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        // No new target: Safari does not focus a clicked button. The outside press above closes it.
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`kit-t kit-focus kit-press flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 ${
          open ? "bg-white/[0.1] text-foreground" : "text-muted hover:text-foreground"
        }`}
      >
        Explore
        <Icon
          name="chevron-down"
          className={`af-menu-chevron h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open ? (
        <nav
          ref={panelRef}
          id={panelId}
          aria-label="Explore"
          onPointerMove={(e) => paintLit(e.target, e.clientX, e.clientY)}
          className="animate-menu-in absolute right-4 top-full z-50 mt-2 w-[min(1000px,calc(100vw-2rem))] rounded-2xl border border-white/[0.14] bg-[#0f0f15] p-3 shadow-[0_40px_90px_-24px_rgb(0_0_0/0.9)] sm:right-6 sm:p-4"
        >
          <div className="grid gap-x-4 gap-y-5 lg:grid-cols-[1fr_1fr_1fr_270px]">
            {GROUPS.map((group) => (
              <div key={group.id} className="min-w-0">
                <p className="mb-2 px-3 text-[13px] text-muted">{group.label}</p>
                <ul className="flex flex-col gap-1">
                  {group.rooms.map((room) => {
                    const active = isCurrent(pathname, room);
                    return (
                      <li key={room.id}>
                        <Link
                          href={room.href}
                          aria-label={room.label}
                          aria-describedby={`${panelId}-${room.id}`}
                          aria-current={active ? "page" : undefined}
                          data-selected={active ? "true" : undefined}
                          onPointerEnter={() => setPreview(room.id)}
                          onFocus={() => setPreview(room.id)}
                          onClick={() => setOpen(false)}
                          className={`lit ${HUE_CLASS[room.hue]} flex items-center gap-3 px-3 py-2.5`}
                        >
                          <RoomTile room={room} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium leading-tight text-foreground">{room.label}</span>
                            <span id={`${panelId}-${room.id}`} className="mt-0.5 block text-[13px] leading-snug text-muted">
                              {room.blurb}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}

            {/* A live picture of the room you point at. From lg up only. */}
            <div
              aria-hidden
              className={`${HUE_CLASS[shown.hue]} hidden flex-col overflow-hidden rounded-xl border border-white/10 lg:flex`}
              style={{
                background:
                  "radial-gradient(90% 70% at 50% 30%, color-mix(in oklab, var(--room) 24%, transparent), transparent 75%), #0c0c12",
              }}
            >
              <div className="flex flex-1 items-center justify-center px-4 pt-5" data-play="true">
                <RoomPreview key={shown.id} room={shown.id} className="h-36 w-full max-w-[230px]" />
              </div>
              <div className="px-4 pb-4 pt-2">
                <p className="font-display text-[22px] leading-tight text-foreground">{shown.title}</p>
                {shown.soft ? <p className="room-ink mt-0.5 text-[13px] leading-snug">{shown.soft}</p> : null}
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
            <Link
              href={CHANGELOG.href}
              onClick={() => setOpen(false)}
              className="kit-t kit-focus flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-white/[0.07] hover:text-foreground sm:h-9"
            >
              <Icon name="history" className="h-4 w-4" />
              What&apos;s new
            </Link>
            <button
              type="button"
              onClick={() => {
                // Focus goes back to "Explore" first, so closing the search returns there.
                closeAndRestore();
                onSearch();
              }}
              className="kit-t kit-focus flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-sm text-muted hover:bg-white/[0.07] hover:text-foreground sm:h-9"
            >
              <Icon name="search" className="h-4 w-4" />
              Search everything
              <Kbd>⌘K</Kbd>
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}

export function PhoneMenu({
  pathname,
  onSearch,
}: {
  pathname: string;
  onSearch: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(pathname);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const home = ROOMS.find((r) => r.id === "home")!;

  if (pathname !== prevPath) {
    setPrevPath(pathname);
    setOpen(false);
  }

  function close() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const sheet = sheetRef.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet?.querySelector<HTMLElement>("[data-close] button")?.focus();
    function onKey(e: KeyboardEvent) {
      if (paletteOpen()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key !== "Tab" || !sheet) return;
      const list = Array.from(sheet.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      const at = list.findIndex((el) => el === document.activeElement);
      const jump = trapTarget(list.length, at, e.shiftKey);
      if (jump !== null) {
        e.preventDefault();
        list[jump]?.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
    };
  }, [open]);

  function row(room: RoomInfo) {
    const active = isCurrent(pathname, room);
    return (
      <li key={room.id}>
        <Link
          href={room.href}
          aria-label={room.label}
          aria-current={active ? "page" : undefined}
          data-selected={active ? "true" : undefined}
          onClick={() => setOpen(false)}
          className={`lit ${HUE_CLASS[room.hue]} flex min-h-12 items-center gap-3 px-3 py-2`}
        >
          <RoomTile room={room} />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-medium leading-tight text-foreground">{room.label}</span>
            <span className="mt-0.5 block text-[13px] leading-snug text-muted">{room.blurb}</span>
          </span>
        </Link>
      </li>
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="kit-t kit-focus kit-press flex min-h-10 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-muted hover:text-foreground"
      >
        Menu
        <Icon name="chevron-down" className="h-3.5 w-3.5" />
      </button>
      {open
        ? createPortal(
            <div
              ref={sheetRef}
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
              className="kit-fade-in fixed inset-0 z-[80] flex flex-col bg-[#0a0a10]"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-56"
                style={{ background: "radial-gradient(80% 100% at 50% 0%, rgb(94 106 210 / 0.28), transparent 75%)" }}
              />
              <div className="relative flex items-center justify-between px-4 py-3">
                <span className="font-display text-[28px] leading-none text-foreground">Where to?</span>
                <span data-close>
                  <IconButton icon="x" aria-label="Close menu" variant="secondary" onClick={close} />
                </span>
              </div>
              <nav
                aria-label="App destinations"
                onPointerMove={(e) => paintLit(e.target, e.clientX, e.clientY)}
                className="relative flex-1 overflow-y-auto overscroll-contain px-4 pb-8"
              >
                <ul className="mb-5">{row(home)}</ul>
                {GROUPS.map((group) => (
                  <div key={group.id} className="mb-5">
                    <p className="mb-2 px-1 text-[13px] text-muted">{group.label}</p>
                    <ul className="flex flex-col gap-1.5">{group.rooms.map(row)}</ul>
                  </div>
                ))}
                <ul className="flex flex-col gap-1.5 border-t border-white/10 pt-4">
                  {row(CHANGELOG)}
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        // Let the sheet go first: it holds the page still and the keyboard.
                        close();
                        requestAnimationFrame(onSearch);
                      }}
                      className="lit room-hue-accent flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 py-2 text-left"
                    >
                      <span
                        aria-hidden
                        className="stage-tile flex h-9 w-9 shrink-0 items-center justify-center"
                        style={{ borderRadius: 11 }}
                      >
                        <span className="room-ink h-[18px] w-[18px]">
                          <Icon name="search" className="block h-full w-full" />
                        </span>
                      </span>
                      <span className="text-[15px] font-medium text-foreground">Search everything</span>
                    </button>
                  </li>
                </ul>
              </nav>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
