"use client";

// Orbital "fleet" hero visual. A center "core" tile dispatches
// work outward to nine flagship agents riding three concentric, slowly
// spinning orbit rings, with a hardcoded starfield behind everything for
// depth. Pure CSS transforms — no canvas, no three.js, no new deps.
//
// Mouse-move parallax tilts the whole scene toward the pointer, a
// rAF + lerp pattern (damped, applied via a ref so there's
// no per-frame re-render), now also resetting back to neutral on
// pointerleave. Disabled under prefers-reduced-motion or a coarse (touch)
// pointer, same as before — the scene then sits flat with every orbit ring
// and node in its static (unrotated, upright) resting position.
//
// The rings stand still while the pointer is over the picture or a tile has
// the keyboard focus (moving tiles are hard to click). The tile that is
// pointed at shows its name and one line in a small label that is kept inside
// the screen, and the same words appear in a fixed-height line below.

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { AGENT_VISUALS, AgentGlyph } from "@/components/agent-visual";
import { LogoMark } from "@/components/brand/logo";
import { softLineFor } from "@/lib/studio-copy";
import { tapWords, useTouch } from "@/lib/touch";

import { orbitCaption } from "./copy";

const MAX_TILT_DEG = 8;
const LERP_FACTOR = 0.08;

// Hardcoded (not Math.random) so server and client render the same
// markup — a random starfield would mismatch on hydration.
const STARS: {
  top: number;
  left: number;
  size: number;
  opacity: number;
  pulse?: boolean;
}[] = [
  { top: 8, left: 12, size: 1.5, opacity: 0.3 },
  { top: 15, left: 42, size: 1, opacity: 0.2 },
  { top: 22, left: 78, size: 2, opacity: 0.35, pulse: true },
  { top: 30, left: 5, size: 1, opacity: 0.18 },
  { top: 35, left: 60, size: 1.5, opacity: 0.28 },
  { top: 40, left: 88, size: 1, opacity: 0.22 },
  { top: 45, left: 25, size: 2, opacity: 0.4, pulse: true },
  { top: 50, left: 50, size: 1, opacity: 0.15 },
  { top: 55, left: 15, size: 1.5, opacity: 0.3 },
  { top: 60, left: 72, size: 1, opacity: 0.2 },
  { top: 65, left: 35, size: 2, opacity: 0.38, pulse: true },
  { top: 70, left: 92, size: 1, opacity: 0.18 },
  { top: 75, left: 8, size: 1.5, opacity: 0.32 },
  { top: 78, left: 55, size: 1, opacity: 0.22 },
  { top: 82, left: 28, size: 2, opacity: 0.36, pulse: true },
  { top: 85, left: 80, size: 1, opacity: 0.2 },
  { top: 88, left: 45, size: 1.5, opacity: 0.28 },
  { top: 92, left: 18, size: 1, opacity: 0.16 },
  { top: 95, left: 65, size: 2, opacity: 0.34, pulse: true },
  { top: 10, left: 90, size: 1, opacity: 0.2 },
  { top: 18, left: 25, size: 1.5, opacity: 0.26 },
  { top: 28, left: 48, size: 1, opacity: 0.18 },
  { top: 58, left: 5, size: 1.5, opacity: 0.3 },
  { top: 90, left: 95, size: 1, opacity: 0.2 },
];

type OrbitNode = {
  slug: keyof typeof AGENT_VISUALS;
  name: string;
  // Degrees clockwise from 12 o'clock — converted to a left/top percentage
  // (relative to the node's own ring container) below, so positioning
  // survives the ring's CSS rotation for free instead of fighting it with
  // a transform-based translateX.
  angleDeg: number;
};

type Ring = {
  key: string;
  sizePct: number;
  durationSec: number;
  reverse: boolean;
  nodes: OrbitNode[];
};

const RINGS: Ring[] = [
  {
    key: "outer",
    sizePct: 100,
    durationSec: 90,
    reverse: false,
    nodes: [
      { slug: "deep-research", name: "Deep Research", angleDeg: 15 },
      { slug: "creative-writer", name: "Creative Writer", angleDeg: 100 },
      { slug: "market-intelligence", name: "Market Intelligence", angleDeg: 195 },
      { slug: "web-navigator", name: "Web Navigator", angleDeg: 280 },
    ],
  },
  {
    key: "middle",
    sizePct: 72,
    durationSec: 60,
    reverse: true,
    nodes: [
      { slug: "data-analyst", name: "Data Analyst", angleDeg: 60 },
      { slug: "youtube-research", name: "YouTube Research", angleDeg: 180 },
      { slug: "clinical-research", name: "Clinical Research", angleDeg: 300 },
    ],
  },
  {
    key: "inner",
    sizePct: 46,
    durationSec: 40,
    reverse: false,
    nodes: [
      { slug: "code-reviewer", name: "Code Reviewer", angleDeg: 45 },
      { slug: "fact-checker", name: "Fact Checker", angleDeg: 225 },
    ],
  },
];

// left/top percentage on a circle of radius 50% (i.e. touching the edge
// of whatever square container it's computed against), 0deg = 12 o'clock,
// clockwise. Pure deterministic math — safe at both render and hydration.
const ORBIT_COUNT = RINGS.reduce((n, r) => n + r.nodes.length, 0);

function pointOnRing(angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    left: 50 + 50 * Math.sin(rad),
    top: 50 - 50 * Math.cos(rad),
  };
}

type ActiveTile = {
  slug: string;
  name: string;
  line: string;
  /** Tile centre and bottom edge, in pixels from the picture's top-left corner. */
  x: number;
  bottom: number;
};

function OrbitNodeTile({
  node,
  ring,
  paused,
  onActive,
}: {
  node: OrbitNode;
  ring: Ring;
  paused: boolean;
  onActive: (tile: ActiveTile | null, from: HTMLElement) => void;
}) {
  const { left, top } = pointOnRing(node.angleDeg);
  const playState = paused ? "paused" : "running";

  function show(el: HTMLElement) {
    onActive(
      { slug: node.slug, name: node.name, line: softLineFor(node.slug), x: 0, bottom: 0 },
      el,
    );
  }

  return (
    <div
      className="absolute"
      style={{
        left: `${left}%`,
        top: `${top}%`,
        transform: "translate(-50%, -50%) translateZ(40px)",
      }}
    >
      {/* Counter-spins at the ring's own rate/direction, reversed — the
          net rotation on this subtree stays 0deg, so the tile and its
          label stay upright while the ring itself keeps orbiting them. */}
      <div
        className={ring.reverse ? "animate-orbit-spin" : "animate-orbit-spin-reverse"}
        style={{ animationDuration: `${ring.durationSec}s`, animationPlayState: playState }}
      >
        <Link
          href={`/agents/${node.slug}`}
          aria-label={`Open ${node.name}`}
          onPointerEnter={(e) => show(e.currentTarget)}
          onPointerLeave={(e) => onActive(null, e.currentTarget)}
          onFocus={(e) => show(e.currentTarget)}
          onBlur={(e) => onActive(null, e.currentTarget)}
          className="group pointer-events-auto relative -m-1 block rounded-xl p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          {/* The tile carries its own hue border; no glow. */}
          <div className="rounded-lg transition-transform duration-200 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none">
            <AgentGlyph slug={node.slug} name={node.name} size="md" />
          </div>
        </Link>
      </div>
    </div>
  );
}

export function HeroOrbital() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });
  const rafId = useRef<number | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const [over, setOver] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [active, setActive] = useState<ActiveTile | null>(null);
  const touch = useTouch();
  const caption = orbitCaption(ORBIT_COUNT, active);
  const paused = over || focusIn;

  function handleActive(tile: ActiveTile | null, from: HTMLElement) {
    const box = containerRef.current;
    if (!tile || !box) {
      setActive(null);
      return;
    }
    const c = box.getBoundingClientRect();
    const r = from.getBoundingClientRect();
    setActive({ ...tile, x: r.left + r.width / 2 - c.left, bottom: r.bottom - c.top });
  }

  // Put the label under its tile, but never let it run past the screen edge.
  useLayoutEffect(() => {
    const label = labelRef.current;
    const box = containerRef.current;
    if (!label || !box || !active) return;
    const boxLeft = box.getBoundingClientRect().left;
    const width = label.offsetWidth;
    const screen = document.documentElement.clientWidth;
    const edge = 8;
    const wanted = active.x - width / 2;
    const left = Math.max(edge - boxLeft, Math.min(wanted, screen - edge - boxLeft - width));
    label.style.left = `${left}px`;
    label.style.top = `${active.bottom + 8}px`;
  }, [active]);

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;

    if (reduceMotion || coarsePointer) {
      return;
    }

    function handlePointerMove(e: PointerEvent) {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) return;

      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;
      target.current = {
        x: (0.5 - relY) * 2 * MAX_TILT_DEG,
        y: (relX - 0.5) * 2 * MAX_TILT_DEG,
      };
      wake();
    }

    function handlePointerLeave() {
      target.current = { x: 0, y: 0 };
      wake();
    }

    // Runs only while the picture is still turning, then rests.
    function wake() {
      if (rafId.current === null) rafId.current = requestAnimationFrame(tick);
    }

    function tick() {
      const cur = current.current;
      const tgt = target.current;
      cur.x += (tgt.x - cur.x) * LERP_FACTOR;
      cur.y += (tgt.y - cur.y) * LERP_FACTOR;
      if (sceneRef.current) {
        sceneRef.current.style.transform = `rotateX(${cur.x.toFixed(2)}deg) rotateY(${cur.y.toFixed(2)}deg)`;
      }
      const moving = Math.abs(tgt.x - cur.x) > 0.01 || Math.abs(tgt.y - cur.y) > 0.01;
      rafId.current = moving ? requestAnimationFrame(tick) : null;
    }

    const el = containerRef.current;
    window.addEventListener("pointermove", handlePointerMove);
    el?.addEventListener("pointerleave", handlePointerLeave);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      el?.removeEventListener("pointerleave", handlePointerLeave);
      if (rafId.current !== null) cancelAnimationFrame(rafId.current);
      rafId.current = null;
    };
  }, []);

  return (
    <div className="flex min-w-0 flex-col items-center gap-5">
    <div
      ref={containerRef}
      role="group"
      aria-label="The agent fleet. Each icon opens that agent."
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => setOver(false)}
      onFocus={() => setFocusIn(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusIn(false);
      }}
      className="af-hub-light relative mx-auto aspect-square w-[280px] max-w-full sm:w-[380px] lg:w-[520px]"
      style={{ perspective: "1000px" }}
    >
      <div
        ref={sceneRef}
        className="absolute inset-0"
        style={{ transformStyle: "preserve-3d" }}
      >
        {/* (a) Starfield, back layer. */}
        <div
          aria-hidden
          className="absolute inset-0"
          style={{ transform: "translateZ(-40px)" }}
        >
          {STARS.map((s, i) => (
            <span
              key={i}
              className={`absolute rounded-full bg-foreground ${s.pulse ? "animate-pulse-soft" : ""}`}
              style={{
                top: `${s.top}%`,
                left: `${s.left}%`,
                width: `${s.size}px`,
                height: `${s.size}px`,
                opacity: s.opacity,
              }}
            />
          ))}
        </div>

        {/* (b) + (c) Orbit rings and their agent nodes. */}
        {RINGS.map((ring) => (
          <div
            key={ring.key}
            className={`pointer-events-none absolute rounded-full border border-hairline/60 ${
              ring.reverse ? "animate-orbit-spin-reverse" : "animate-orbit-spin"
            }`}
            style={{
              width: `${ring.sizePct}%`,
              height: `${ring.sizePct}%`,
              top: `${(100 - ring.sizePct) / 2}%`,
              left: `${(100 - ring.sizePct) / 2}%`,
              animationDuration: `${ring.durationSec}s`,
              animationPlayState: paused ? "paused" : "running",
              transformStyle: "preserve-3d",
            }}
          >
            {ring.nodes.map((node) => (
              <OrbitNodeTile key={node.slug} node={node} ring={ring} paused={paused} onActive={handleActive} />
            ))}
          </div>
        ))}

        {/* (d) Center core, front-most layer. */}
        <div
          className="absolute left-1/2 top-1/2"
          style={{ transform: "translate(-50%, -50%) translateZ(80px)" }}
        >
          <div className="relative flex h-[72px] w-[72px] items-center justify-center">
            <div className="relative flex h-full w-full items-center justify-center rounded-2xl border border-accent/50 bg-[linear-gradient(180deg,#23233a,#15151f)] shadow-[0_0_44px_-10px_var(--accent)]">
              <LogoMark size={34} className="text-[color-mix(in_oklab,var(--accent)_70%,white)]" />
            </div>
          </div>
        </div>
      </div>

      {active ? (
        <div
          ref={labelRef}
          aria-hidden
          className="pointer-events-none absolute z-10 w-max max-w-[14rem] rounded-lg border border-hairline bg-surface-2 px-3 py-2 shadow-lg"
        >
          <p className="text-sm font-medium text-foreground">{active.name}</p>
          <p className="text-xs text-muted">{active.line}</p>
        </div>
      ) : null}
    </div>

      <p aria-live="polite" className="h-10 max-w-xs text-center text-sm leading-5 text-muted">
        {touch ? tapWords(caption) : caption}
      </p>
    </div>
  );
}
