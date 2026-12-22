"use client";

// Our own small charts, drawn as SVG from the rows: horizontal bars, a line and
// a donut. Each mark can be reached with the keyboard, and hovering or focusing
// one shows its exact value in the readout line under the chart.

import { useState } from "react";

import { barSpans, formatNumber, formatTick, type Series } from "./chart-data";

const DONUT_COLOURS = ["var(--hue-blue)", "var(--hue-violet)", "var(--hue-cyan)", "var(--hue-amber)", "var(--hue-green)", "var(--hue-red)"];

function pct(v: number, total: number): string {
  return total > 0 ? `${Math.round((v / total) * 100)}%` : "";
}

export function Readout({ text, what }: { text: string; what: string }) {
  return (
    <p className="min-h-[1.5rem] text-sm text-foreground" aria-live="polite">
      {text || <span className="text-muted [@media(hover:none)]:hidden">{`Point at ${what} to see its exact number.`}</span>}
    </p>
  );
}

export function BarChart({ series }: { series: Series }) {
  const [active, setActive] = useState<number | null>(null);
  const { zero, bars } = barSpans(series.values);
  const total = series.values.reduce((a, b) => a + b, 0);
  const text = active === null ? "" : `${series.labels[active]}: ${formatNumber(series.values[active])}${series.values.every((v) => v >= 0) ? ` (${pct(series.values[active], total)} of the total)` : ""}`;
  return (
    <div className="space-y-3">
      <ul className="space-y-1.5" aria-label={`${series.valueColumn} by ${series.labelColumn}`}>
        {series.labels.map((label, i) => {
          const bar = bars[i];
          return (
            <li
              key={`${label}-${i}`}
              tabIndex={0}
              aria-label={`${label}: ${formatNumber(series.values[i])}`}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="kit-focus group grid grid-cols-[minmax(3rem,6.5rem)_minmax(3rem,1fr)_auto] items-center gap-2 rounded-lg px-1.5 py-1"
              data-active={active === i ? "true" : undefined}
            >
              <span className="truncate text-sm text-muted group-data-[active=true]:text-foreground">{label}</span>
              <span className="relative h-6 rounded-md bg-white/[0.04]">
                <span
                  className="absolute inset-y-0 rounded-md transition-[width,filter] duration-300 group-data-[active=true]:brightness-125"
                  style={{
                    left: `${bar.left}%`,
                    width: `${Math.max(bar.width, 1.5)}%`,
                    background: bar.negative
                      ? "linear-gradient(90deg, color-mix(in oklab, var(--hue-red) 90%, white), color-mix(in oklab, var(--hue-red) 55%, #16161d))"
                      : "linear-gradient(90deg, color-mix(in oklab, var(--room) 55%, #16161d), color-mix(in oklab, var(--room) 90%, white))",
                  }}
                />
                {zero > 0 && zero < 100 ? <span aria-hidden className="absolute inset-y-0 w-px bg-white/30" style={{ left: `${zero}%` }} /> : null}
              </span>
              <span className="min-w-[3.5rem] text-right text-sm tabular-nums text-foreground">{formatNumber(series.values[i])}</span>
            </li>
          );
        })}
      </ul>
      <Readout text={text} what="a bar" />
    </div>
  );
}

export function LineChart({ series }: { series: Series }) {
  const [active, setActive] = useState<number | null>(null);
  const W = 640;
  const H = 260;
  const L = 52;
  const R = 16;
  const T = 16;
  const B = 36;
  const n = series.values.length;
  const lo = Math.min(0, ...series.values);
  const top = Math.max(0, ...series.values);
  const hi = top === lo ? lo + 1 : top;
  const x = (i: number) => L + (n === 1 ? (W - L - R) / 2 : ((W - L - R) * i) / (n - 1));
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const path = series.values.map((v, i) => `${i === 0 ? "M" : "L"} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const area = `${path} L ${x(n - 1).toFixed(1)} ${y(0)} L ${x(0).toFixed(1)} ${y(0)} Z`;
  const ticks = [lo, lo + (hi - lo) / 2, hi];
  const every = Math.ceil(n / 8);
  const text = active === null ? "" : `${series.labels[active]}: ${formatNumber(series.values[active])}`;
  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${series.valueColumn} over time`} className="h-auto w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="rgb(255 255 255 / 0.08)" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill="#a1a1aa">
              {formatTick(t, hi - lo)}
            </text>
          </g>
        ))}
        <path d={area} fill="color-mix(in oklab, var(--room) 16%, transparent)" />
        <path d={path} fill="none" stroke="color-mix(in oklab, var(--room) 80%, white)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {series.labels.map((label, i) =>
          i % every === 0 || i === n - 1 ? (
            <text key={`t-${label}-${i}`} x={x(i)} y={H - 12} textAnchor="middle" fontSize={12} fill="#a1a1aa">
              {label}
            </text>
          ) : null,
        )}
        {series.values.map((v, i) => (
          <circle
            key={`p-${i}`}
            cx={x(i)}
            cy={y(v)}
            r={active === i ? 7 : 4.5}
            fill={active === i ? "#fff" : "color-mix(in oklab, var(--room) 80%, white)"}
            stroke="#0c0c12"
            strokeWidth={2}
            tabIndex={0}
            aria-label={`${series.labels[i]}: ${formatNumber(v)}`}
            className="kit-focus cursor-pointer outline-none focus-visible:stroke-white"
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
          />
        ))}
      </svg>
      <Readout text={text} what="a dot" />
    </div>
  );
}

export function DonutChart({ series }: { series: Series }) {
  const [active, setActive] = useState<number | null>(null);
  const total = series.values.reduce((a, b) => a + b, 0);
  const R = 70;
  const C = 2 * Math.PI * R;
  const offsets = series.values.map((_, i) => series.values.slice(0, i).reduce((a, b) => a + (b / total) * C, 0));
  const text = active === null ? "" : `${series.labels[active]}: ${formatNumber(series.values[active])} (${pct(series.values[active], total)})`;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-6">
        <svg viewBox="0 0 200 200" role="img" aria-label={`${series.valueColumn} split by ${series.labelColumn}`} className="h-48 w-48 shrink-0 -rotate-90">
          {series.values.map((v, i) => {
            const len = (v / total) * C;
            return (
              <circle
                key={`${series.labels[i]}-${i}`}
                cx={100}
                cy={100}
                r={R}
                fill="none"
                stroke={DONUT_COLOURS[i % DONUT_COLOURS.length]}
                strokeWidth={active === i ? 34 : 28}
                strokeDasharray={`${Math.max(len - 2, 0)} ${C}`}
                strokeDashoffset={-offsets[i]}
                tabIndex={0}
                aria-label={`${series.labels[i]}: ${formatNumber(v)}`}
                className="kit-focus cursor-pointer outline-none"
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            );
          })}
        </svg>
        <ul className="space-y-1.5 text-sm">
          {series.labels.map((label, i) => (
            <li key={`${label}-${i}`} className="flex items-center gap-2.5">
              <span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: DONUT_COLOURS[i % DONUT_COLOURS.length] }} />
              <span className="text-foreground">{label}</span>
              <span className="tabular-nums text-muted">{pct(series.values[i], total)}</span>
            </li>
          ))}
        </ul>
      </div>
      <Readout text={text} what="a slice" />
    </div>
  );
}
