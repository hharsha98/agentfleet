"use client";

import { useEffect, useState } from "react";

import { Icon, type IconName } from "@/components/landing/icons";

import { cx, elapsedMs, formatElapsed } from "./kit-logic";

export type Status =
  | "idle"
  | "queued"
  | "running"
  | "done"
  | "failed"
  | "not-run"
  | "sample"
  | "recorded";

type Look = { label: string; icon: IconName | null; pill: string };

// Each state differs in SHAPE (icon or dot, border style), not only in colour,
// so they stay apart for colour-blind readers. "Not run" is a dashed, hollow
// pill with a minus; "failed" is a red pill with a cross. Only "running" has
// a pulsing dot.
const LOOK: Record<Status, Look> = {
  idle: { label: "Idle", icon: null, pill: "border-white/15 bg-white/[0.04] text-zinc-300" },
  queued: { label: "Queued", icon: "clock", pill: "border-white/15 bg-white/[0.06] text-zinc-300" },
  running: {
    label: "Running",
    icon: null,
    pill: "border-accent/50 bg-accent/15 text-[var(--accent-soft)]",
  },
  done: { label: "Done", icon: "check", pill: "border-hue-green/35 bg-hue-green/12 text-ok-soft" },
  failed: { label: "Failed", icon: "x", pill: "border-hue-red/40 bg-hue-red/15 text-danger-soft" },
  "not-run": {
    label: "Not run",
    icon: "minus",
    pill: "border-dashed border-white/25 bg-transparent text-zinc-400",
  },
  sample: {
    label: "Sample",
    icon: "flask",
    pill: "border-hue-amber/35 bg-hue-amber/12 text-warn-soft",
  },
  recorded: {
    label: "Recorded",
    icon: "history",
    pill: "border-hue-violet/35 bg-hue-violet/12 text-hue-violet",
  },
};

export type StatusPillProps = {
  status: Status;
  /** Replace the default text, e.g. "Saved". */
  label?: string;
  className?: string;
};

export function StatusPill({ status, label, className }: StatusPillProps) {
  const look = LOOK[status];
  return (
    <span
      data-status={status}
      className={cx(
        "inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-medium",
        look.pill,
        className,
      )}
    >
      {status === "running" ? (
        <span aria-hidden className="kit-pulse h-1.5 w-1.5 rounded-full bg-[var(--accent-soft)]" />
      ) : status === "idle" ? (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full border border-current" />
      ) : look.icon ? (
        <Icon name={look.icon} className="h-3.5 w-3.5" />
      ) : null}
      {label ?? look.label}
    </span>
  );
}

export type ElapsedTimeProps = {
  /** When it started, in milliseconds (Date.now() style). */
  startedAt: number;
  /** When it ended. Leave out while still running. */
  endedAt?: number;
  className?: string;
};

export function ElapsedTime({ startedAt, endedAt, className }: ElapsedTimeProps) {
  const running = endedAt === undefined;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    // One tick per second, only while running. Cleared as soon as it ends.
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  return (
    <span
      role="timer"
      suppressHydrationWarning
      className={cx("tabular-nums", className)}
    >
      {formatElapsed(elapsedMs(startedAt, endedAt, now))}
    </span>
  );
}
