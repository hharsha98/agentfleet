import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

import { HUE_CLASSES, type Hue } from "@/components/landing/icons";
import { Reveal } from "@/components/landing/reveal";

// Shared dashboard stat tile (UI-5 Chunk D1): a label, a big mono value, an
// optional sub-line (delta/context), and an optional hue-tinted icon tile or
// live "pulse" dot — same glow-tile idiom as PageHeader/IconTile so stat
// rows read as one system with the rest of the app. Server-compatible (no
// hooks of its own); the only client boundary is Reveal, exactly like
// PageHeader, so it can be dropped into server or "use client" pages alike.
export function StatCard({
  label,
  value,
  sub,
  icon,
  hue = "blue",
  pulse = false,
  delay = 0,
  className = "",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  hue?: Hue;
  pulse?: boolean;
  delay?: number;
  className?: string;
}) {
  const c = HUE_CLASSES[hue];
  const iconEl = isValidElement(icon)
    ? cloneElement(icon as ReactElement<{ className?: string }>, {
        className: `relative h-4 w-4 ${c.icon}`,
      })
    : icon;

  // Every call site that has no number yet passes the literal em-dash as
  // `value` (18 of them, e.g. missions/usage/templates pages) rather than
  // a loading/empty prop of their own. Detecting that sentinel here — not
  // adding a new prop — is what keeps the public API unchanged while
  // letting the placeholder read as "nothing to show yet" instead of a
  // broken number: quieter weight/color, no jumbo mono treatment.
  const isPlaceholder = value === "—";

  return (
    // No hover styling, deliberately — same reasoning as Panel: a stat tile
    // displays a number, it does not go anywhere when clicked.
    <Reveal delay={delay} className={`af-card bg-surface-1 p-4 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-muted">{label}</p>
        {pulse ? (
          <span className="relative flex h-2 w-2 shrink-0 translate-y-0.5" aria-hidden="true">
            <span
              className={`absolute inline-flex h-full w-full animate-pulse-soft motion-reduce:animate-none rounded-full ${c.icon.replace("text-", "bg-")}`}
            />
            <span className={`relative inline-flex h-2 w-2 rounded-full ${c.icon.replace("text-", "bg-")}`} />
          </span>
        ) : icon ? (
          <div
            aria-hidden="true"
            className={`relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border ${c.tile}`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute -inset-2 rounded-full ${c.glow} blur-lg`}
            />
            {iconEl}
          </div>
        ) : null}
      </div>
      <p
        className={`mt-1 truncate tabular-nums ${
          isPlaceholder
            ? "text-xl font-normal text-muted/70"
            : "text-2xl font-medium sm:text-3xl"
        }`}
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Reveal>
  );
}
