"use client";

// A "what would happen?" slider for the public demo, where the real caps cannot be changed.
// It only reads today's use from the page and saves nothing.

import { useState } from "react";

import { Slider } from "@/components/kit";
import { Meter } from "@/components/room";

import { previewFit, previewMax } from "./logic";

const fmt = (n: number) => n.toLocaleString("en-US");

export function LimitPreview({ todayTokens }: { todayTokens: number }) {
  const max = previewMax(todayTokens);
  const [limit, setLimit] = useState<number | null>(null);
  const value = Math.min(limit ?? Math.round(max / 4), max);
  const { fits, over } = previewFit(todayTokens, value);

  return (
    <div className="room-panel mb-5 p-5 sm:p-6">
      <h3 className="text-base font-medium text-foreground">What would happen?</h3>
      <p className="mt-0.5 text-[13px] text-muted">Just a preview. Nothing is saved.</p>
      {todayTokens <= 0 ? (
        <p className="mt-4 text-sm text-muted">Nothing has been used today yet, so there is nothing to compare. Ask an agent something and come back.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div>
            <p id="limit-preview-label" className="mb-2 text-sm text-foreground">
              If the daily limit were
            </p>
            <Slider
              aria-labelledby="limit-preview-label"
              value={value}
              onChange={setLimit}
              min={0}
              max={max}
              step={Math.max(1, Math.round(max / 50))}
              formatValue={(v) => `${fmt(v)} tokens`}
            />
          </div>
          <Meter label="Today's use under that limit" value={fits} max={value} format={fmt} />
          <p aria-live="polite" className="text-sm leading-relaxed text-muted">
            {over === 0
              ? `All ${fmt(todayTokens)} tokens used today would fit.`
              : `${fmt(fits)} of today's ${fmt(todayTokens)} tokens would fit. The other ${fmt(over)} would get the short "limit reached" message.`}
          </p>
        </div>
      )}
    </div>
  );
}
