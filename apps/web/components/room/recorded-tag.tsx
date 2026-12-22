"use client";

import { Icon } from "@/components/landing/icons";

function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function formatLongDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/** A small pill that says "this is a recording, not live", with its date. */
export function RecordedTag({
  capturedAt,
  durationMs,
  kind = "recorded",
}: {
  capturedAt?: string;
  durationMs?: number;
  kind?: "recorded" | "sample";
}) {
  const noun = kind === "sample" ? "Sample" : "Recorded run";
  const day = capturedAt ? formatDay(capturedAt) : "";
  const text = day ? `${noun}, ${day}` : noun;

  const parts: string[] = [];
  if (kind === "sample") parts.push("This is an example made up for this page.");
  else parts.push("This is a real run that was saved earlier. Nothing here is running right now.");
  if (capturedAt) parts.push(`Saved on ${formatLongDay(capturedAt)}.`);
  if (durationMs !== undefined) parts.push(`It took ${(durationMs / 1000).toFixed(1)} seconds.`);

  return (
    <span
      title={parts.join(" ")}
      className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs leading-none text-muted"
    >
      <Icon name="history" className="h-3.5 w-3.5 room-ink" />
      {/* The date is in the viewer's time zone, so server and browser can differ. */}
      <span suppressHydrationWarning>{text}</span>
    </span>
  );
}
