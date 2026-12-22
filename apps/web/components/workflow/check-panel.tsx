"use client";

// What "Check" found, in plain words. Each line is a button: press it and the
// canvas jumps to the step it is about.

import { useEffect, useRef } from "react";

import { Button, IconButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import type { CheckResult } from "./check-logic";

export function CheckPanel({
  result,
  error,
  onShow,
  onClose,
}: {
  result: CheckResult | null;
  error: string | null;
  onShow: (nodeIds: string[]) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const seen = useRef<CheckResult | null>(null);

  // A new answer is announced and brought into view once.
  useEffect(() => {
    if (result && seen.current !== result) {
      seen.current = result;
      ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [result]);

  if (!result && !error) return null;
  const good = result?.ok === true;

  return (
    <section
      ref={ref}
      aria-label="Check result"
      className="room-panel mt-4 scroll-mt-32 p-5"
      style={{ borderColor: good ? "color-mix(in oklab, var(--hue-green) 40%, transparent)" : undefined }}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden
            className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              error ? "bg-hue-amber/15 text-hue-amber" : good ? "bg-hue-green/15 text-ok-soft" : "bg-hue-red/15 text-danger-soft"
            }`}
          >
            <Icon name={error ? "alert-triangle" : good ? "check" : "alert-triangle"} className="h-4 w-4" />
          </span>
          <div className="min-w-0" role="status">
            <p className="font-display text-[26px] leading-tight text-foreground">{error ? "The check did not finish" : result?.headline}</p>
            {error ? <p className="mt-1 text-sm leading-snug text-muted">{error}</p> : null}
          </div>
        </div>
        <IconButton aria-label="Close the check result" icon="x" size="sm" onClick={onClose} />
      </div>

      {result && result.items.length > 0 ? (
        <ul className="mt-5 divide-y divide-hairline">
          {result.items.map((item) => (
            <li key={item.key} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 text-[15px] leading-snug text-foreground">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[12px] leading-tight ${
                      item.tone === "problem" ? "border-hue-red/40 text-danger-soft" : "border-hue-amber/40 text-warn-soft"
                    }`}
                  >
                    {item.tone === "problem" ? "Fix this" : "Tip"}
                  </span>
                  {item.where ? <span className="text-muted">{item.where}</span> : null}
                </p>
                <p className="mt-1.5 text-[15px] leading-snug text-foreground">{item.sentence}</p>
                <p className="mt-1 text-[13px] leading-snug text-muted">{item.fix}</p>
              </div>
              {item.nodeIds.length > 0 ? (
                <Button size="sm" variant="secondary" onClick={() => onShow(item.nodeIds)}>
                  Show me
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
