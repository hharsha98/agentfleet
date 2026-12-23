"use client";

// Small line-art pictures, one per room (viewBox 160 x 96). Each rests in a
// still pose and plays only while its closest .lit parent is hovered or
// focused, or when an ancestor has data-play (see the .rp rules in
// globals.css). They are decoration: hidden from screen readers.

import type { CSSProperties, ReactNode } from "react";

import { HUE_CLASS, roomById, type RoomId } from "@/lib/rooms";

const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const origin = (value: string): CSSProperties => ({ transformOrigin: value });
const pivot = (x: number, y: number, rotate = 0): CSSProperties => ({
  transformBox: "view-box",
  transformOrigin: `${x}px ${y}px`,
  transform: rotate ? `rotate(${rotate}deg)` : undefined,
});

const HUES = ["blue", "violet", "cyan", "amber", "green"] as const;

function Box({ x, y, w, h, r = 6 }: { x: number; y: number; w: number; h: number; r?: number }) {
  return <rect x={x} y={y} width={w} height={h} rx={r} className="rp-soft rp-ink" />;
}

function Bar({ x1, x2, y, soft = false }: { x1: number; x2: number; y: number; soft?: boolean }) {
  return <line x1={x1} x2={x2} y1={y} y2={y} className={soft ? "rp-line" : "rp-ink"} strokeWidth={soft ? 1.5 : 1.75} />;
}

const PICTURES: Record<RoomId, () => ReactNode> = {
  // Tiles orbiting a hub.
  home: () => (
    <>
      <circle cx={80} cy={48} r={34} className="rp-line" strokeDasharray="2 5" />
      <circle cx={80} cy={48} r={19} className="rp-line" />
      <g data-rp="orbit1">
        <circle cx={80} cy={48} r={34} stroke="none" />
        <Box x={74} y={8} w={12} h={12} r={4} />
        <Box x={103} y={58} w={12} h={12} r={4} />
        <Box x={45} y={58} w={12} h={12} r={4} />
      </g>
      <g data-rp="orbit2">
        <circle cx={80} cy={48} r={19} stroke="none" />
        <circle cx={99} cy={48} r={3} className="rp-fill" stroke="none" />
        <circle cx={61} cy={48} r={3} className="rp-fill" stroke="none" />
      </g>
      <Box x={69} y={37} w={22} h={22} r={7} />
      <circle cx={80} cy={48} r={3.5} className="rp-fill" stroke="none" />
    </>
  ),
  // Two bubbles, the second one writes its lines.
  chat: () => (
    <>
      <Box x={14} y={12} w={86} h={28} r={9} />
      <Bar x1={25} x2={78} y={22} />
      <Bar x1={25} x2={58} y={31} soft />
      <Box x={60} y={50} w={86} h={36} r={9} />
      <g>
        <line data-rp="write" style={{ ...origin("left center"), ...d(0) }} x1={72} x2={134} y1={60} y2={60} className="rp-ink" strokeWidth={1.75} />
        <line data-rp="write" style={{ ...origin("left center"), ...d(250) }} x1={72} x2={124} y1={68} y2={68} className="rp-ink" strokeWidth={1.75} />
        <line data-rp="write" style={{ ...origin("left center"), ...d(500) }} x1={72} x2={102} y1={76} y2={76} className="rp-ink" strokeWidth={1.75} />
      </g>
    </>
  ),
  // A card moving across three lanes.
  missions: () => (
    <>
      {[10, 60, 110].map((x) => (
        <rect key={x} x={x} y={12} width={40} height={72} rx={8} className="rp-line" />
      ))}
      <rect x={16} y={54} width={28} height={13} rx={4} className="rp-line" />
      <rect x={116} y={30} width={28} height={13} rx={4} className="rp-line" />
      <g data-rp="lane">
        <rect x={16} y={22} width={28} height={20} rx={5} className="rp-soft rp-ink" />
        <line x1={22} x2={38} y1={30} y2={30} className="rp-ink" />
        <line x1={22} x2={31} y1={36} y2={36} className="rp-line" />
      </g>
    </>
  ),
  // Light running through three linked tiles.
  workflows: () => (
    <>
      <line x1={30} x2={130} y1={48} y2={48} className="rp-line" strokeWidth={1.75} />
      <line
        data-rp="run"
        x1={30}
        x2={130}
        y1={48}
        y2={48}
        pathLength={100}
        strokeDasharray="14 86"
        strokeWidth={3}
        className="rp-ink"
        style={{ opacity: 0 }}
      />
      {[12, 62, 112].map((x, i) => (
        <g key={x}>
          <Box x={x} y={30} w={36} h={36} r={9} />
          {i === 0 ? <circle cx={x + 18} cy={48} r={5} className="rp-fill" stroke="none" /> : null}
          {i === 1 ? <path d={`M${x + 11} 48h14M${x + 18} 41v14`} className="rp-ink" /> : null}
          {i === 2 ? <path d={`M${x + 11} 49l5 5 10-11`} className="rp-ink" /> : null}
        </g>
      ))}
    </>
  ),
  // A clock hand turning, then a card appears.
  automations: () => (
    <>
      <circle cx={46} cy={48} r={28} className="rp-soft rp-ink" />
      {[0, 90, 180, 270].map((a) => (
        <line key={a} x1={46} x2={46} y1={24} y2={28} className="rp-line" style={pivot(46, 48, a)} />
      ))}
      <line data-rp="hand" x1={46} x2={46} y1={48} y2={30} className="rp-ink" strokeWidth={2} style={pivot(46, 48, 50)} />
      <circle cx={46} cy={48} r={2.5} className="rp-fill" stroke="none" />
      <path d="M78 48h12" className="rp-line" strokeDasharray="2 4" />
      <g data-rp="pop">
        <Box x={96} y={30} w={52} h={36} r={9} />
        <path d="M108 48l6 6 12-13" className="rp-ink" strokeWidth={2} />
      </g>
    </>
  ),
  // Five bars moving around a circle.
  voice: () => (
    <>
      <circle cx={80} cy={48} r={36} className="rp-line" />
      <circle cx={80} cy={48} r={28} className="rp-line" strokeDasharray="2 6" />
      {[14, 26, 38, 26, 14].map((h, i) => (
        <rect
          key={i}
          data-rp="bar"
          x={62 + i * 9}
          y={48 - h / 2}
          width={5}
          height={h}
          rx={2.5}
          className="rp-fill"
          stroke="none"
          style={d(i * 110)}
        />
      ))}
    </>
  ),
  // A hub with five coloured tiles.
  agents: () => {
    const spots = [
      [80, 14],
      [112, 37],
      [100, 75],
      [60, 75],
      [48, 37],
    ];
    return (
      <>
        {spots.map(([x, y], i) => (
          <line key={`l${i}`} x1={80} y1={48} x2={x} y2={y} className="rp-line" />
        ))}
        {spots.map(([x, y], i) => {
          const hue = HUES[i];
          return (
            <rect
              key={i}
              data-rp="dot"
              x={x - 8}
              y={y - 8}
              width={16}
              height={16}
              rx={5}
              style={{
                ...d(i * 260),
                stroke: `var(--hue-${hue})`,
                fill: `color-mix(in oklab, var(--hue-${hue}) 30%, #14141a)`,
              }}
            />
          );
        })}
        <Box x={68} y={36} w={24} h={24} r={8} />
        <circle cx={80} cy={48} r={3.5} className="rp-fill" stroke="none" />
      </>
    );
  },
  // A card dropping into a slot.
  templates: () => (
    <>
      <rect x={28} y={54} width={104} height={30} rx={9} className="rp-line" strokeDasharray="4 4" />
      <g data-rp="drop">
        <Box x={46} y={22} w={68} h={46} r={9} />
        <Bar x1={56} x2={96} y={36} />
        <Bar x1={56} x2={84} y={46} soft />
        <path d="M102 56v6M99 59h6" className="rp-ink" />
      </g>
    </>
  ),
  // A page where one line lights up and connects to a question bubble.
  documents: () => (
    <>
      <Box x={16} y={10} w={60} h={76} r={7} />
      {[24, 34, 54, 64, 74].map((y, i) => (
        <Bar key={y} x1={25} x2={i % 2 ? 56 : 66} y={y} soft />
      ))}
      <line data-rp="glow" x1={25} x2={66} y1={44} y2={44} className="rp-fill" strokeWidth={3.5} />
      <path data-rp="glow" d="M68 44h14c6 0 6-2 12-2" className="rp-ink" strokeDasharray="3 3" />
      <g data-rp="glow">
        <Box x={96} y={26} w={50} h={36} r={11} />
        <path d="M116 40c0-4 3-6 6-6s6 2 6 5.5c0 4-6 4.5-6 8" className="rp-ink" strokeWidth={1.75} />
        <circle cx={122} cy={52} r={1.2} className="rp-fill" stroke="none" />
      </g>
    </>
  ),
  // Two bars racing in two lanes.
  playground: () => (
    <>
      {[30, 58].map((y) => (
        <rect key={y} x={22} y={y} width={122} height={10} rx={5} className="rp-line" />
      ))}
      <rect data-rp="race-a" x={22} y={30} width={122} height={10} rx={5} className="rp-fill" stroke="none" style={{ ...origin("left center"), transform: "scaleX(0.86)" }} />
      <rect data-rp="race-b" x={22} y={58} width={122} height={10} rx={5} className="rp-soft rp-ink" style={{ ...origin("left center"), transform: "scaleX(0.58)" }} />
      <Box x={4} y={26} w={14} h={18} r={5} />
      <Box x={4} y={54} w={14} h={18} r={5} />
    </>
  ),
  // A four-dot loop with a rising line.
  lab: () => (
    <>
      <circle cx={50} cy={48} r={28} className="rp-line" />
      <circle data-rp="loop" cx={50} cy={48} r={28} pathLength={100} strokeDasharray="14 86" strokeWidth={3} className="rp-ink" style={{ opacity: 0 }} />
      {[
        [50, 20],
        [78, 48],
        [50, 76],
        [22, 48],
      ].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={4} className="rp-fill" stroke="none" />
      ))}
      <line x1={104} x2={148} y1={80} y2={80} className="rp-line" />
      <g data-rp="rise" style={origin("50% 100%")}>
        <polyline points="106,72 120,62 134,46 146,22" className="rp-ink" strokeWidth={2} />
        <circle cx={146} cy={22} r={3.5} className="rp-fill" stroke="none" />
      </g>
    </>
  ),
  // Three checks appearing.
  evals: () => (
    <>
      {[20, 48, 76].map((y, i) => (
        <g key={y}>
          <g data-rp="check" style={d(i * 450)}>
            <circle cx={30} cy={y} r={10} className="rp-soft rp-ink" />
            <path d={`M25 ${y}l4 4 7-8`} className="rp-ink" strokeWidth={2} />
          </g>
          <Bar x1={52} x2={128 - i * 10} y={y - 3} />
          <Bar x1={52} x2={100 - i * 8} y={y + 6} soft />
        </g>
      ))}
    </>
  ),
  // A shield with one dot bouncing off and one passing.
  guardrails: () => (
    <>
      <path
        d="M80 10 108 21v26c0 18-12 29-28 37C64 76 52 65 52 47V21Z"
        className="rp-soft rp-ink"
        strokeWidth={1.75}
      />
      <path d="M69 46l8 8 14-16" className="rp-ink" strokeWidth={2} />
      <circle data-rp="bounce" cx={24} cy={34} r={4.5} style={{ fill: "var(--hue-red)" }} stroke="none" />
      <circle data-rp="pass" cx={24} cy={64} r={4.5} style={{ fill: "var(--hue-green)" }} stroke="none" />
    </>
  ),
  // A gauge needle and four bars.
  usage: () => (
    <>
      <path d="M18 72A38 38 0 0 1 94 72" className="rp-line" strokeWidth={6} />
      <path d="M18 72A38 38 0 0 1 56 34" className="rp-ink" strokeWidth={6} />
      <line data-rp="needle" x1={56} x2={56} y1={72} y2={42} className="rp-ink" strokeWidth={2.25} style={pivot(56, 72, 20)} />
      <circle cx={56} cy={72} r={4.5} className="rp-fill" stroke="none" />
      {[20, 34, 26, 44].map((h, i) => (
        <rect
          key={i}
          data-rp="rise"
          x={106 + i * 12}
          y={82 - h}
          width={8}
          height={h}
          rx={2.5}
          className="rp-fill"
          stroke="none"
          style={{ ...origin("50% 100%"), ...d(i * 140) }}
        />
      ))}
    </>
  ),
  // A timeline with three dots.
  changelog: () => (
    <>
      <line x1={32} x2={32} y1={14} y2={82} className="rp-line" strokeWidth={1.75} />
      {[22, 48, 74].map((y, i) => (
        <g key={y}>
          <circle data-rp="dot" cx={32} cy={y} r={5.5} className="rp-fill" stroke="none" style={d(i * 330)} />
          <rect x={50} y={y - 8} width={64 - i * 8} height={7} rx={3.5} className="rp-ink" strokeWidth={0} style={{ fill: "rgb(255 255 255 / 0.3)" }} />
          <rect x={50} y={y + 2} width={42 - i * 4} height={6} rx={3} style={{ fill: "rgb(255 255 255 / 0.13)" }} stroke="none" />
        </g>
      ))}
    </>
  ),
};

export function RoomPreview({ room, className = "" }: { room: RoomId; className?: string }) {
  const info = roomById(room);
  return (
    <svg
      viewBox="0 0 160 96"
      fill="none"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`rp ${HUE_CLASS[info.hue]} ${className}`}
    >
      {PICTURES[room]()}
    </svg>
  );
}
