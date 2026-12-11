import { gradeOf, percentLabel } from "./logic";

const SIZE = 132;
const STROKE = 10;
const RADIUS = (SIZE - STROKE) / 2;
const CIRC = 2 * Math.PI * RADIUS;

const ARC_COLOR = {
  perfect: "var(--hue-green)",
  partial: "var(--hue-amber)",
  none: "var(--hue-red)",
  empty: "var(--muted)",
} as const;

type PassRingProps = {
  /** 0..1 from a real (non-sample) run, or null when there is no such run. */
  rate: number | null;
  passed: number;
  total: number;
};

// A static ring. "Not run yet" is a dashed hollow ring with no number, so it
// can never be mistaken for a real 0%.
export function PassRing({ rate, passed, total }: PassRingProps) {
  const center = SIZE / 2;

  if (rate === null) {
    return (
      <div
        role="img"
        aria-label="Not run yet"
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: SIZE, height: SIZE }}
      >
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          <circle
            cx={center}
            cy={center}
            r={RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.25)"
            strokeWidth={2}
            strokeDasharray="4 6"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-sm font-medium text-foreground">Not run yet</span>
        </div>
      </div>
    );
  }

  const grade = gradeOf(passed, total);
  const filled = CIRC * rate;
  return (
    <div
      role="img"
      aria-label={`Last run: ${passed} of ${total} cases passed, ${percentLabel(rate)}`}
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: SIZE, height: SIZE }}
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="-rotate-90">
        <circle cx={center} cy={center} r={RADIUS} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={STROKE} />
        {rate > 0 && (
          <circle
            cx={center}
            cy={center}
            r={RADIUS}
            fill="none"
            stroke={ARC_COLOR[grade]}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${filled} ${CIRC - filled}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-semibold tabular-nums">{percentLabel(rate)}</span>
        <span className="text-xs tabular-nums text-muted">
          {passed} of {total} passed
        </span>
      </div>
    </div>
  );
}
