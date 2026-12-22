"use client";

// A thin strip under the canvas that says, in one sentence, what runs when.
// Below it, the same order as a list you can fold open.

import { Icon } from "@/components/landing/icons";

import { firstLine, type StepOrder } from "./graph-model";

export function OrderStrip({
  sentence,
  loop,
  order,
  nameOf,
  selectedId,
  onSelect,
  tour,
}: {
  sentence: string;
  loop: boolean;
  order: StepOrder;
  nameOf: (slug: string) => string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** The "Show me around" button. */
  tour?: React.ReactNode;
}) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl border border-hairline bg-white/[0.025] px-4 py-3">
        <p aria-live="polite" className={`flex min-w-0 flex-1 basis-80 items-start gap-2.5 text-[15px] leading-snug ${loop ? "text-warn-soft" : "text-foreground"}`}>
          <Icon name={loop ? "alert-triangle" : "list-checks"} className="mt-0.5 h-4 w-4 shrink-0 room-ink" />
          <span data-testid="order-sentence">{sentence}</span>
        </p>
        {tour}
      </div>

      {order.steps.length > 0 ? (
        <details className="group mt-2">
          <summary className="kit-focus flex min-h-10 w-fit cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            <Icon name="chevron-right" className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-90" />
            See every step in order
          </summary>
          <ol className="mt-1 divide-y divide-hairline rounded-2xl border border-hairline">
            {order.steps.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onSelect(n.id)}
                  className={`kit-t kit-focus-inset flex w-full cursor-pointer items-baseline gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/[0.04] ${
                    selectedId === n.id ? "bg-white/[0.06]" : ""
                  }`}
                >
                  <span className="w-5 shrink-0 font-display text-[18px] tabular-nums text-muted">{order.numberById[n.id]}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-foreground">{n.title.trim() || nameOf(n.agent_slug)}</span>
                    <span className="block truncate text-[13px] text-muted">
                      {nameOf(n.agent_slug)}
                      {firstLine(n.instruction) ? `. ${firstLine(n.instruction)}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
