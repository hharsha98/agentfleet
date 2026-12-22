"use client";

// The stage: a live picture of what a room does, made of glowing tiles and
// links in the same style as the front page's orbit. Tiles are real buttons
// (or links), links are SVG paths measured from the tiles' pixel positions,
// and a caption bar at the bottom always explains the thing under the pointer.
//
// Motion never lies: a tile pings only while its state is "active", and a link
// carries a travelling light only while it is "active". The tilt follows the
// pointer with ONE requestAnimationFrame loop that runs only while the pointer
// moves over the stage and stops as soon as the picture has caught up.

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon, type Hue, type IconName } from "@/components/landing/icons";
import { tapWords, useTouch } from "@/lib/touch";

import { linkGeometry, linkTooShort, NAME_LIMIT, nameRoom, STAGE_SIZES, stageScale, type Point } from "./stage-layout";

export type StageState = "idle" | "active" | "done" | "failed" | "waiting" | "dim";

export type StageNode = {
  id: string;
  label: string;
  icon?: IconName;
  /** A number or a very short text drawn in the tile instead of an icon. */
  glyph?: string;
  /** No label under the tile. Its name is still read out. */
  quiet?: boolean;
  agentSlug?: string;
  hue?: Hue;
  /** Centre of the tile, in percent of the stage's picture area. */
  x: number;
  y: number;
  size?: "sm" | "md" | "lg";
  state?: StageState;
  /** One plain sentence shown in the caption bar while this tile is pointed at. */
  caption?: string;
  /** A short text on the tile's corner, for example a count. */
  badge?: string;
  /** The widest its name may get, in percent of the picture. Without it only the edges count. */
  nameWidth?: number;
  /** Keep the name on one line and end it with "…" when there is no room. */
  oneLine?: boolean;
  href?: string;
};

export type StageLink = {
  from: string;
  to: string;
  state?: "idle" | "active" | "done";
  /** Sideways bend in percent of the link's length. */
  bend?: number;
  label?: string;
};

export type StageProps = {
  nodes: StageNode[];
  links?: StageLink[];
  ariaLabel: string;
  /** Shown in the caption bar when nothing is pointed at. */
  caption: string;
  height?: string;
  /** Faint ellipses around the first large tile, like the front page's orbit. */
  rings?: 0 | 1 | 2 | 3;
  tilt?: boolean;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  entrance?: boolean;
  hideLabels?: boolean;
  className?: string;
  /** Extra content laid over the picture area (it must position itself). */
  children?: ReactNode;
  /** Sits to the right of the caption, for example a small button. */
  footer?: ReactNode;
};

/** A finger needs this much, also where the tile is drawn smaller. */
const FINGER = 44;
const RADIUS = { sm: 13, md: 16, lg: 24 } as const;

const STATE_TEXT: Record<StageState, string> = {
  idle: "",
  active: "working now",
  done: "done",
  failed: "failed",
  waiting: "waiting for you",
  dim: "",
};

const MAX_TILT = 5;
const LERP = 0.12;

function resolveVisual(node: StageNode): { icon: IconName; hue: Hue | null } {
  const visual = node.agentSlug ? AGENT_VISUALS[node.agentSlug] : undefined;
  const icon = node.icon ?? visual?.icon ?? "bot";
  const hue = node.hue ?? visual?.hue ?? (node.agentSlug ? hueForSlug(node.agentSlug) : null);
  return { icon, hue };
}

function StateBadge({ state }: { state: StageState }) {
  if (state !== "done" && state !== "failed" && state !== "waiting") return null;
  const tone =
    state === "done"
      ? "bg-hue-green text-[#06210f]"
      : state === "failed"
        ? "bg-hue-red text-[#2a0705]"
        : "bg-hue-amber text-[#2a1b02]";
  const icon: IconName = state === "done" ? "check" : state === "failed" ? "x" : "pause";
  return (
    <span
      aria-hidden
      className={`absolute -bottom-1.5 -right-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full ring-2 ring-[#0c0c12] ${tone}`}
    >
      <Icon name={icon} className="h-3 w-3" />
    </span>
  );
}

type NodeViewProps = {
  node: StageNode;
  dim: number;
  iconPx: number;
  compact: boolean;
  /** The room the name has, in pixels. Null until the picture is measured. */
  room: number | null;
  hideLabel: boolean;
  selected: boolean;
  selectable: boolean;
  controlled: boolean;
  delay: number | null;
  onHover: (id: string | null) => void;
  onPress: (node: StageNode) => void;
};

function NodeView({
  node,
  dim,
  iconPx,
  compact,
  room,
  hideLabel,
  selected,
  selectable,
  controlled,
  delay,
  onHover,
  onPress,
}: NodeViewProps) {
  const state = node.state ?? "idle";
  const size = node.size ?? "md";
  const { icon, hue } = resolveVisual(node);
  const stateText = STATE_TEXT[state];
  const name = [node.label, stateText, node.badge].filter(Boolean).join(", ");
  const tileStyle: CSSProperties = {
    width: dim,
    height: dim,
    borderRadius: RADIUS[size],
    ...(hue ? ({ "--node": `var(--hue-${hue})` } as CSSProperties) : null),
  };
  const common = {
    className:
      "stage-node group relative flex cursor-pointer flex-col items-center outline-none" +
      (delay !== null ? " room-node-in" : ""),
    style: delay !== null ? ({ "--d": `${delay}ms` } as CSSProperties) : undefined,
    "data-state": state,
    "data-selected": selected ? "true" : undefined,
    "aria-label": name,
    onPointerEnter: () => onHover(node.id),
    onPointerLeave: () => onHover(null),
    onFocus: () => onHover(node.id),
    onBlur: () => onHover(null),
  };
  const widest = size === "lg" ? NAME_LIMIT.lg : compact ? NAME_LIMIT.phone : NAME_LIMIT.md;
  const inner = (
    <>
      {dim < FINGER ? <span aria-hidden className="absolute" style={{ inset: (dim - FINGER) / 2 }} /> : null}
      <span className="stage-tile relative flex items-center justify-center" style={tileStyle} data-state={state}>
        {state === "active" ? (
          <span
            aria-hidden
            className="room-ping pointer-events-none absolute inset-0 border-2"
            style={{ borderRadius: RADIUS[size], borderColor: "var(--node)" }}
          />
        ) : null}
        {node.glyph ? (
          <span
            aria-hidden
            className="font-display leading-none tabular-nums"
            style={{ color: "color-mix(in oklab, var(--node) 40%, white)", fontSize: iconPx * (node.glyph.length > 2 ? 0.85 : 1.15) }}
          >
            {node.glyph}
          </span>
        ) : (
          <span style={{ color: "color-mix(in oklab, var(--node) 55%, white)", width: iconPx, height: iconPx }}>
            <Icon name={icon} className="block h-full w-full" />
          </span>
        )}
        <StateBadge state={state} />
        {node.badge ? (
          <span
            aria-hidden
            className={`absolute min-w-[20px] rounded-full bg-[#0c0c12] px-1.5 py-0.5 text-center text-xs font-medium leading-none text-foreground ring-1 ring-white/20 ${compact || size === "sm" ? "-right-4 -top-3" : "-right-2 -top-2"}`}
          >
            {node.badge}
          </span>
        ) : null}
      </span>
      {hideLabel ? null : (
        <span
          aria-hidden
          className={`stage-label pointer-events-none absolute left-1/2 top-full mt-2 w-max -translate-x-1/2 overflow-hidden text-ellipsis px-1.5 py-0.5 text-center leading-tight text-foreground ${
            compact ? "text-[12px]" : "text-[13px]"
          } ${node.oneLine ? "whitespace-nowrap" : ""}`}
          style={{ maxWidth: room === null ? widest : Math.min(widest, room) }}
        >
          {node.label}
        </span>
      )}
    </>
  );
  return (
    <div
      className="absolute"
      style={{
        left: `${node.x}%`,
        top: `${node.y}%`,
        transform: "translate(-50%, -50%)",
        zIndex: state === "active" ? 2 : 1,
      }}
    >
      {node.href ? (
        <Link href={node.href} {...common}>
          {inner}
        </Link>
      ) : (
        <button
          type="button"
          {...common}
          aria-pressed={controlled && selectable ? selected : undefined}
          onClick={() => onPress(node)}
        >
          {inner}
        </button>
      )}
    </div>
  );
}

export function Stage({
  nodes,
  links = [],
  ariaLabel,
  caption,
  height = "clamp(300px, 36vw, 440px)",
  rings = 0,
  tilt = true,
  selectedId,
  onSelect,
  entrance = true,
  hideLabels = false,
  className = "",
  children,
  footer,
}: StageProps) {
  const touch = useTouch();
  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [settled, setSettled] = useState(!entrance);

  const loop = useRef({ raf: 0, tx: 0, ty: 0, cx: 0, cy: 0, sx: 50, sy: 50, inside: false });

  // The entrance delays only matter for the first second; later arrivals pop in at once.
  useEffect(() => {
    if (!entrance) return;
    const t = window.setTimeout(() => setSettled(true), 1400);
    return () => window.clearTimeout(t);
  }, [entrance]);

  // Measure the picture area, so links can be drawn in pixels.
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setBox({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Tilt and pointer light: one rAF loop, alive only while the pointer is inside
  // (and for the few frames it needs to settle back to flat).
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const state = loop.current;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

    function tick() {
      state.cx += (state.tx - state.cx) * LERP;
      state.cy += (state.ty - state.cy) * LERP;
      const el = tiltRef.current;
      if (el && tilt) {
        el.style.transform = `perspective(900px) rotateX(${state.cx.toFixed(2)}deg) rotateY(${state.cy.toFixed(2)}deg)`;
      }
      root!.style.setProperty("--sx", `${state.sx}px`);
      root!.style.setProperty("--sy", `${state.sy}px`);
      // Arrived: rest until the pointer moves again (or, outside, for good).
      if (Math.abs(state.tx - state.cx) < 0.02 && Math.abs(state.ty - state.cy) < 0.02) {
        if (el && !state.inside) el.style.transform = "";
        state.raf = 0;
        return;
      }
      state.raf = requestAnimationFrame(tick);
    }
    function start() {
      if (!state.raf) state.raf = requestAnimationFrame(tick);
    }
    function onMove(e: PointerEvent) {
      if (!finePointer.matches || calm.matches) return;
      const r = root!.getBoundingClientRect();
      state.inside = true;
      state.sx = e.clientX - r.left;
      state.sy = e.clientY - r.top;
      const rx = (e.clientX - r.left) / r.width - 0.5;
      const ry = (e.clientY - r.top) / r.height - 0.5;
      state.tx = -ry * 2 * MAX_TILT;
      state.ty = rx * 2 * MAX_TILT;
      root!.dataset.hover = "true";
      start();
    }
    function onLeave() {
      state.inside = false;
      state.tx = 0;
      state.ty = 0;
      delete root!.dataset.hover;
      start();
    }
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);
    return () => {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
      if (state.raf) cancelAnimationFrame(state.raf);
      state.raf = 0;
    };
  }, [tilt]);

  const compact = box.w > 0 && box.w < 480;
  const scale = STAGE_SIZES[stageScale(box.w)];
  const sizes = scale.tile;
  const icons = scale.icon;
  const controlled = selectedId !== undefined;
  const selected = controlled ? selectedId : pinned;
  const focusNode = nodes.find((n) => n.id === (hoverId ?? selected ?? ""));
  const words = focusNode?.caption ?? caption;
  const shownCaption = touch ? tapWords(words) : words;

  function press(node: StageNode) {
    if (onSelect) onSelect(node.id);
    else setPinned((p) => (p === node.id ? null : node.id));
  }

  // Pixel centres, for the links.
  const centre = (n: StageNode): Point => ({ x: (n.x / 100) * box.w, y: (n.y / 100) * box.h });
  const radius = (n: StageNode) => sizes[n.size ?? "md"] / 2;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const hub = nodes.find((n) => n.size === "lg") ?? null;
  const hubPx = hub ? centre(hub) : { x: box.w / 2, y: box.h / 2 };
  const ringScale = rings === 1 ? [1] : rings === 2 ? [0.55, 1] : rings === 3 ? [0.4, 0.7, 1] : [];
  const linkDelay = entrance && !settled ? Math.min(nodes.length * 45 + 120, 700) : 0;

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={ariaLabel}
      className={`room-stage group/stage [--cap:60px] sm:[--cap:48px] ${className}`}
      style={{ height }}
    >
      {/* Pointer light, drawn only while the pointer is over the stage. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-data-[hover=true]/stage:opacity-100"
        style={{
          background:
            "radial-gradient(320px circle at var(--sx, 50%) var(--sy, 50%), color-mix(in oklab, var(--room) 16%, transparent), transparent 70%)",
        }}
      />

      <div ref={plotRef} className="absolute inset-x-0 top-0 bottom-[var(--cap)]">
        <div ref={tiltRef} className="absolute inset-0" style={{ transformOrigin: "50% 50%" }}>
          {box.w > 0 ? (
            <svg
              aria-hidden
              className="pointer-events-none absolute inset-0"
              width={box.w}
              height={box.h}
              viewBox={`0 0 ${box.w} ${box.h}`}
              fill="none"
            >
              {ringScale.map((k, i) => (
                <ellipse
                  key={k}
                  cx={hubPx.x}
                  cy={hubPx.y}
                  rx={(box.w * 0.34 * k * (compact ? 0.92 : 1))}
                  ry={(box.h * 0.3 * k)}
                  stroke="rgb(255 255 255 / 0.13)"
                  strokeWidth={1}
                  strokeDasharray={i === ringScale.length - 1 ? undefined : "2 7"}
                />
              ))}
              {links.map((link, i) => {
                const a = byId.get(link.from);
                const b = byId.get(link.to);
                if (!a || !b) return null;
                const pa = centre(a);
                const pb = centre(b);
                if (linkTooShort(pa, pb, radius(a), radius(b))) return null;
                const g = linkGeometry(pa, pb, radius(a), radius(b), link.bend ?? 0);
                const state = link.state ?? "idle";
                const base =
                  state === "idle"
                    ? "rgb(255 255 255 / 0.18)"
                    : state === "done"
                      ? "color-mix(in oklab, var(--room) 62%, transparent)"
                      : "color-mix(in oklab, var(--room) 38%, transparent)";
                return (
                  <g
                    key={`${link.from}-${link.to}-${i}`}
                    className={entrance && !settled ? "room-link-in" : undefined}
                    style={{ "--d": `${linkDelay}ms` } as CSSProperties}
                  >
                    <path d={g.d} stroke={base} strokeWidth={state === "idle" ? 1.25 : 1.75} strokeLinecap="round" />
                    {state === "active" ? (
                      <path
                        d={g.d}
                        pathLength={100}
                        className="room-travel"
                        stroke="color-mix(in oklab, var(--room) 70%, white)"
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                    ) : null}
                    <circle
                      cx={g.end.x}
                      cy={g.end.y}
                      r={state === "idle" ? 2.5 : 3.25}
                      fill={state === "idle" ? "rgb(255 255 255 / 0.3)" : "color-mix(in oklab, var(--room) 75%, white)"}
                    />
                  </g>
                );
              })}
            </svg>
          ) : null}

          {/* Link labels sit over the lines on a small dark backing. */}
          {box.w > 0
            ? links.map((link, i) => {
                const a = byId.get(link.from);
                const b = byId.get(link.to);
                if (!link.label || !a || !b) return null;
                const pa = centre(a);
                const pb = centre(b);
                if (linkTooShort(pa, pb, radius(a), radius(b))) return null;
                const g = linkGeometry(pa, pb, radius(a), radius(b), link.bend ?? 0);
                return (
                  <span
                    key={`l-${link.from}-${link.to}-${i}`}
                    className="pointer-events-none absolute z-[1] rounded-md bg-[#0c0c12]/85 px-1.5 py-0.5 text-[12px] leading-none text-muted"
                    style={{ left: g.mid.x, top: g.mid.y, transform: "translate(-50%, -50%)" }}
                  >
                    {link.label}
                  </span>
                );
              })
            : null}

          {nodes.map((node, i) => (
            <NodeView
              key={node.id}
              node={node}
              dim={sizes[node.size ?? "md"]}
              iconPx={icons[node.size ?? "md"]}
              compact={compact}
              room={box.w > 0 ? nameRoom(node.x, box.w, node.nameWidth) : null}
              hideLabel={hideLabels || node.quiet === true}
              selected={selected === node.id}
              selectable={Boolean(onSelect)}
              controlled={controlled}
              delay={entrance ? (settled ? 0 : Math.min(i * 45, 500)) : null}
              onHover={setHoverId}
              onPress={press}
            />
          ))}
          {children}
        </div>
      </div>

      {/* The caption bar: always there, fixed height, so nothing jumps. */}
      <div
        aria-live="off"
        className="absolute inset-x-0 bottom-0 z-10 flex h-[var(--cap)] items-center gap-3 border-t border-white/[0.07] bg-[#0a0a10]/70 px-4 backdrop-blur-sm"
      >
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            background: "var(--room)",
            boxShadow: "0 0 10px 1px color-mix(in oklab, var(--room) 70%, transparent)",
          }}
        />
        <p
          key={shownCaption}
          className={`room-link-in line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug sm:text-sm ${
            focusNode ? "text-foreground" : "text-muted"
          }`}
          style={{ "--d": "0ms" } as CSSProperties}
        >
          {shownCaption}
        </p>
        {footer ? <div className="shrink-0">{footer}</div> : null}
      </div>
    </div>
  );
}
