"use client";

// Ring and Meter: two honest ways to show "how much". A value of null means
// "not run yet", which looks different from zero.

import { useEffect, useState, type ReactNode } from "react";

import type { Hue } from "@/components/landing/icons";
import { HUE_CLASS } from "@/lib/rooms";

function useArrived(): boolean {
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setArrived(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return arrived;
}

export function Ring({
  value,
  size = 128,
  label,
  sublabel,
  hue,
  suffix = "%",
  bare = false,
  center,
}: {
  /** 0 to 100, or null when it has not been measured yet. */
  value: number | null;
  size?: number;
  label: string;
  sublabel?: string;
  hue?: Hue | "accent";
  suffix?: string;
  /** Only the ring, no words under it. The label is still read out. */
  bare?: boolean;
  /** Your own words inside the ring, instead of the percentage. */
  center?: ReactNode;
}) {
  const arrived = useArrived();
  const stroke = Math.max(6, Math.round(size / 15));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = value === null ? 0 : Math.min(100, Math.max(0, value));
  const offset = c * (1 - (arrived ? pct : 0) / 100);

  return (
    <div className={`flex flex-col items-center text-center ${hue ? HUE_CLASS[hue] : ""}`}>
      <div
        role="img"
        aria-label={value === null ? `${label}: not run yet` : `${label}: ${Math.round(pct)}${suffix}`}
        className="relative"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={value === null ? "rgb(255 255 255 / 0.16)" : "rgb(255 255 255 / 0.08)"}
            strokeWidth={value === null ? 2 : stroke}
            strokeDasharray={value === null ? "3 7" : undefined}
            strokeLinecap="round"
          />
          {value !== null ? (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="var(--room)"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
              style={{
                transition: "stroke-dashoffset 800ms var(--ease-out)",
                filter: "drop-shadow(0 0 6px color-mix(in oklab, var(--room) 55%, transparent))",
              }}
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          {center !== undefined ? (
            center
          ) : value === null ? (
            <span className="font-display text-[22px] leading-none text-muted" style={{ fontSize: size * 0.17 }}>
              Not run
            </span>
          ) : (
            <span className="font-display leading-none text-foreground tabular-nums" style={{ fontSize: size * 0.34 }}>
              {Math.round(pct)}
              <span className="text-muted" style={{ fontSize: size * 0.16 }}>
                {suffix}
              </span>
            </span>
          )}
        </div>
      </div>
      {bare ? null : <p className="mt-3 text-sm font-medium text-foreground">{label}</p>}
      {sublabel ? <p className="mt-0.5 max-w-[16ch] text-[13px] leading-snug text-muted">{sublabel}</p> : null}
    </div>
  );
}

export function Meter({
  value,
  max,
  label,
  format = (v: number) => v.toLocaleString(),
  hue,
}: {
  value: number;
  max: number;
  label: string;
  format?: (v: number) => string;
  hue?: Hue | "accent";
}) {
  const arrived = useArrived();
  const safeMax = max > 0 ? max : 1;
  const fraction = Math.min(1, Math.max(0, value / safeMax));
  return (
    <div className={hue ? HUE_CLASS[hue] : ""}>
      <div className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground">{label}</span>
        <span className="tabular-nums text-muted">
          {format(value)} of {format(max)}
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.min(value, max)}
        aria-valuetext={`${format(value)} of ${format(max)}`}
        className="h-2 overflow-hidden rounded-full bg-white/[0.08]"
      >
        <div
          className="h-full origin-left rounded-full"
          style={{
            background: "linear-gradient(90deg, color-mix(in oklab, var(--room) 70%, transparent), var(--room))",
            transform: `scaleX(${arrived ? fraction : 0})`,
            transition: "transform 700ms var(--ease-out)",
          }}
        />
      </div>
    </div>
  );
}
