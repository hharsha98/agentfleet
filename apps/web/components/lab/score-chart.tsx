"use client";

import { Panel } from "@/components/dash/panel";

import {
  barHeight,
  formatDelta,
  formatScore,
  scoreDelta,
  targetScore,
  valueY,
  type ChartPoint,
} from "./lab-logic";
import styles from "./score-chart.module.css";

const HEIGHT = 224;
const PAD_LEFT = 34;
const PAD_RIGHT = 10;
const PAD_TOP = 22;
const PAD_BOTTOM = 28;
const PLOT_H = HEIGHT - PAD_TOP - PAD_BOTTOM;
const GRID = [0, 25, 50, 75, 100];

/**
 * Train vs held-out score for each generation, hand-drawn in SVG (no chart
 * library), in the same style as components/dash/bar-chart.tsx. A score that
 * was never computed shows "not run" - never a zero bar.
 */
export function ScoreChart({
  points,
  championHeldout,
}: {
  points: ChartPoint[];
  championHeldout: number | null;
}) {
  const n = Math.max(points.length, 1);
  const width = Math.max(340, PAD_LEFT + PAD_RIGHT + n * 96);
  const groupW = (width - PAD_LEFT - PAD_RIGHT) / n;
  const barW = Math.min(30, groupW * 0.3);
  const plotBottom = PAD_TOP + PLOT_H;
  const target = targetScore(championHeldout);

  const desc = points
    .map(
      (p) =>
        `${p.label}: training ${formatScore(p.train)}, held-out ${formatScore(p.heldout)}`,
    )
    .join("; ");

  return (
    <Panel
      title="Score per generation"
      description="Out of 100. Training emails are the ones the coach learns from. Held-out emails are never shown to it, so they show whether the gain is real."
      hue="green"
    >
      {points.length === 0 ? (
        <p className="text-sm text-muted">Scores appear here once the first cycle has run.</p>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          className="h-auto w-full"
          role="img"
          aria-label="Score per generation"
        >
          <title>Score per generation</title>
          <desc>{desc}</desc>

          {GRID.map((g) => {
            const y = valueY(g, PAD_TOP, PLOT_H);
            return (
              <g key={g}>
                <line
                  x1={PAD_LEFT}
                  x2={width - PAD_RIGHT}
                  y1={y}
                  y2={y}
                  stroke="var(--hairline)"
                  strokeWidth={1}
                />
                <text x={PAD_LEFT - 6} y={y + 3} textAnchor="end" fontSize={9} fill="var(--muted)">
                  {g}
                </text>
              </g>
            );
          })}

          {points.map((p, i) => {
            const cx = PAD_LEFT + groupW * i + groupW / 2;
            const trainX = cx - barW - 2;
            const heldX = cx + 2;
            const delta = p.status === "candidate" ? scoreDelta(p.heldout, championHeldout) : null;
            const bars = [
              { key: "train", x: trainX, value: p.train, color: "var(--hue-blue)", opacity: 0.6 },
              { key: "heldout", x: heldX, value: p.heldout, color: "var(--hue-green)", opacity: 1 },
            ];
            return (
              <g key={p.key}>
                {bars.map((b) =>
                  b.value == null ? (
                    <g key={`${p.key}-${b.key}-none`}>
                      <rect
                        x={b.x}
                        y={plotBottom - 3}
                        width={barW}
                        height={3}
                        rx={1}
                        fill="none"
                        stroke="var(--muted)"
                        strokeDasharray="2 2"
                        strokeWidth={1}
                      />
                      <text
                        x={b.x + barW / 2}
                        y={plotBottom - 8}
                        textAnchor="middle"
                        fontSize={8}
                        fill="var(--muted)"
                      >
                        not run
                      </text>
                    </g>
                  ) : (
                    <g key={`${p.key}-${b.key}-${Math.round(b.value * 10)}`}>
                      <rect
                        className={styles.bar}
                        x={b.x}
                        y={valueY(b.value, PAD_TOP, PLOT_H)}
                        width={barW}
                        height={Math.max(1, barHeight(b.value, PLOT_H))}
                        rx={2}
                        fill={b.color}
                        opacity={b.opacity}
                      >
                        <title>{`${p.label} ${b.key === "train" ? "training" : "held-out"}: ${formatScore(b.value)}`}</title>
                      </rect>
                      <text
                        x={b.x + barW / 2}
                        y={valueY(b.value, PAD_TOP, PLOT_H) - 4}
                        textAnchor="middle"
                        fontSize={9}
                        fill="var(--foreground)"
                      >
                        {formatScore(b.value)}
                      </text>
                    </g>
                  ),
                )}
                {delta != null ? (
                  <text
                    className={styles.delta}
                    x={Math.min(Math.max(heldX + barW / 2, 56), width - 56)}
                    y={Math.max(11, valueY(p.heldout ?? 0, PAD_TOP, PLOT_H) - 16)}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={600}
                    fill={delta >= 3 ? "var(--hue-green)" : "var(--hue-amber)"}
                  >
                    {`${formatDelta(delta)} on held-out`}
                  </text>
                ) : null}
                <text
                  x={cx}
                  y={HEIGHT - 10}
                  textAnchor="middle"
                  fontSize={10}
                  fill="var(--muted)"
                  fontFamily="var(--font-geist-mono), monospace"
                >
                  {p.label}
                  {p.pending ? " (new)" : ""}
                </text>
              </g>
            );
          })}

          {target != null ? (
            <g>
              <line
                x1={PAD_LEFT}
                x2={width - PAD_RIGHT}
                y1={valueY(target, PAD_TOP, PLOT_H)}
                y2={valueY(target, PAD_TOP, PLOT_H)}
                stroke="var(--hue-amber)"
                strokeWidth={1.25}
                strokeDasharray="5 4"
              />
              <text
                x={width - PAD_RIGHT}
                y={valueY(target, PAD_TOP, PLOT_H) - 4}
                textAnchor="end"
                fontSize={9}
                fill="var(--hue-amber)"
              >
                {`+3 points needed (${formatScore(target)})`}
              </text>
            </g>
          ) : null}
        </svg>
      )}

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
        <li className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-hue-blue/60" />
          Training emails
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden className="h-2.5 w-2.5 rounded-sm bg-hue-green" />
          Held-out emails (the coach never sees them)
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden className="inline-block w-4 border-t border-dashed border-hue-amber" />
          Gain needed to count as real: +3 points over the champion
        </li>
      </ul>
    </Panel>
  );
}
