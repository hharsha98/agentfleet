"use client";

// "Show me around": a spotlight tour. One dimming layer (a huge box-shadow on a
// ring that sits around the highlighted part), one small card with the
// explanation. Parts of the page opt in with data-tour="name". Steps whose part
// is not on the page are skipped. Escape closes, focus stays in the card and
// goes back to the button afterwards. The first time a visitor sees a tour
// button it carries a small pulsing dot.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { Button, IconButton } from "@/components/kit/buttons";
import { trapTarget } from "@/components/kit/kit-logic";
import { paletteOpen } from "@/components/kit/palette-open";
import { Icon } from "@/components/landing/icons";
import { HUE_CLASS } from "@/lib/rooms";
import { tapWords, useTouch } from "@/lib/touch";

import { useRoom } from "./room-context";
import { nextPresent, placeCard, stepLabel, type Box } from "./tour-logic";

export type TourStep = { target: string; title: string; body: string };

const SEEN_EVENT = "af-tour-seen";
const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
const CARD_W = 340;

function seenKey(id: string) {
  return `af-tour-${id}`;
}

function subscribeSeen(onChange: () => void): () => void {
  window.addEventListener(SEEN_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SEEN_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readSeen(id: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(id)) === "1";
  } catch {
    return true;
  }
}

function markSeen(id: string) {
  try {
    window.localStorage.setItem(seenKey(id), "1");
  } catch {
    // Storage can be blocked; the dot then simply stays hidden.
  }
  window.dispatchEvent(new Event(SEEN_EVENT));
}

function findTarget(name: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
}

export function TourButton({ id, steps }: { id: string; steps: TourStep[] }) {
  const room = useRoom();
  const seen = useSyncExternalStore(
    subscribeSeen,
    () => readSeen(id),
    () => true,
  );
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [present, setPresent] = useState<boolean[]>([]);
  const [rect, setRect] = useState<Box | null>(null);
  const [view, setView] = useState({ width: 1280, height: 800 });
  const [cardH, setCardH] = useState(200);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const touch = useTouch();
  const step = steps[index];
  const targetName = step?.target;

  const close = useCallback(() => {
    setOpen(false);
    setRect(null);
    markSeen(id);
    triggerRef.current?.focus();
  }, [id]);

  function start() {
    const flags = steps.map((s) => findTarget(s.target) !== null);
    const first = flags.findIndex(Boolean);
    if (first === -1) return;
    setPresent(flags);
    setIndex(first);
    setOpen(true);
    markSeen(id);
  }

  function go(dir: 1 | -1) {
    const next = nextPresent(present, index, dir);
    if (next === null) {
      if (dir === 1) close();
      return;
    }
    setIndex(next);
  }

  // Bring the highlighted part into view and keep the ring on it while the
  // page scrolls or resizes.
  useEffect(() => {
    if (!open || !targetName) return;
    const el = findTarget(targetName);
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    let raf = 0;
    function measure() {
      raf = 0;
      const target = findTarget(targetName!);
      if (!target) return;
      const r = target.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      setView({ width: window.innerWidth, height: window.innerHeight });
      if (cardRef.current) setCardH(cardRef.current.offsetHeight);
    }
    function schedule() {
      if (!raf) raf = requestAnimationFrame(measure);
    }
    schedule();
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [open, index, targetName]);

  // Keyboard: Escape closes (before the command palette hears it), Tab stays in the card.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (paletteOpen()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        close();
        return;
      }
      if (e.key !== "Tab" || !cardRef.current) return;
      const list = Array.from(cardRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const at = list.findIndex((el) => el === document.activeElement);
      const jump = trapTarget(list.length, at, e.shiftKey);
      if (jump !== null) {
        e.preventDefault();
        list[jump]?.focus();
      } else if (at === -1) {
        e.preventDefault();
        list[0]?.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, close]);

  // Focus the main button of the card whenever the step changes.
  useEffect(() => {
    if (open) cardRef.current?.querySelector<HTMLElement>("[data-tour-primary]")?.focus({ preventScroll: true });
  }, [open, index]);

  const isLast = nextPresent(present, index, 1) === null;
  const hasBack = nextPresent(present, index, -1) !== null;
  const placement = rect ? placeCard(rect, { width: CARD_W, height: cardH }, view) : null;
  const cardStyle: CSSProperties =
    placement && placement.kind !== "sheet"
      ? { top: placement.top, left: placement.left, width: CARD_W }
      : {};

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={start}
        className="kit-t kit-focus kit-press relative inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-white/[0.07] hover:text-foreground sm:h-9"
      >
        <Icon name="compass" className="h-[18px] w-[18px]" />
        Show me around
        {seen ? null : (
          <span
            aria-hidden
            className="room-dot absolute right-1 top-1.5 h-2 w-2 rounded-full"
            style={{ background: "var(--room, var(--accent))" }}
          />
        )}
        {seen ? null : <span className="sr-only">(new)</span>}
      </button>

      {open && step
        ? createPortal(
            <div className={`${room ? HUE_CLASS[room.hue] : "room-hue-accent"} fixed inset-0 z-[90]`}>
              {/* Catches clicks so the page behind does not react while touring. */}
              <div className="absolute inset-0" />
              {rect ? (
                <div
                  aria-hidden
                  className="room-tour-ring pointer-events-none fixed left-0 top-0"
                  style={{
                    width: rect.width + 16,
                    height: rect.height + 16,
                    transform: `translate(${rect.left - 8}px, ${rect.top - 8}px)`,
                  }}
                />
              ) : null}
              <div
                ref={cardRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="af-tour-title"
                style={cardStyle}
                className={`kit-pop-in fixed rounded-2xl border border-white/15 bg-[#14141a] p-5 shadow-[0_28px_70px_-20px_rgb(0_0_0/0.85)] ${
                  placement?.kind === "sheet" || !placement ? "inset-x-3 bottom-3" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 id="af-tour-title" className="font-display text-[26px] font-normal leading-tight text-foreground">
                    {step.title}
                  </h2>
                  <IconButton icon="x" aria-label="Close the tour" variant="ghost" size="sm" onClick={close} />
                </div>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{touch ? tapWords(step.body) : step.body}</p>
                <div className="mt-5 flex items-center justify-between gap-3">
                  <span className="text-xs tabular-nums text-muted">{stepLabel(present, index)}</span>
                  <div className="flex items-center gap-2">
                    {hasBack ? (
                      <Button variant="ghost" size="sm" onClick={() => go(-1)}>
                        Back
                      </Button>
                    ) : null}
                    <Button data-tour-primary size="sm" onClick={() => go(1)}>
                      {isLast ? "Done" : "Next"}
                    </Button>
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
