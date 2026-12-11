"use client";

import { Term } from "@/components/term";

import { COLUMNS, STATUS_HINT, STATUS_TERM, dotClassFor } from "./board-config";

/**
 * Key to the seven task states. Reads COLUMNS, so the order, labels and dot
 * colours are the same objects the columns are built from and cannot drift.
 * It sits outside the board/graph switch because the graph nodes carry the
 * same seven statuses. Folded away by default to keep the board calm.
 */
export function StatusLegend() {
  return (
    <details className="group mt-4 rounded-xl border border-hairline bg-surface-1">
      <summary className="kit-focus-inset flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-2 text-sm text-muted hover:text-foreground">
        <span>What do the statuses mean?</span>
        <span aria-hidden className="text-xs group-open:hidden">
          Show
        </span>
        <span aria-hidden className="hidden text-xs group-open:inline">
          Hide
        </span>
      </summary>
      <div className="border-t border-hairline px-4 pb-4 pt-3">
        <dl className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">
          {COLUMNS.map((col) => {
            const termKey = STATUS_TERM[col.key];
            return (
              <div key={col.key} className="flex items-start gap-1.5 text-xs leading-snug">
                <span
                  aria-hidden="true"
                  className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${dotClassFor(col.hue)}`}
                />
                <dt className="shrink-0 text-foreground">
                  {termKey ? <Term k={termKey}>{col.label}</Term> : col.label}
                </dt>
                <dd className="text-muted">{STATUS_HINT[col.key]}</dd>
              </div>
            );
          })}
        </dl>
        <p className="mt-3 border-t border-hairline pt-3 text-xs leading-snug text-muted">
          Replanned and Skipped only get a column once a task lands in one, so the board can grow a
          column part-way through a run. Every card carries its own{" "}
          <Term k="ordinal">step number</Term>. That is the number a &quot;Replaced by step 7&quot;
          line points at. Graph draws these same tasks as a <Term k="dag">dependency map</Term>{" "}
          instead of columns: which step waits on which.
        </p>
      </div>
    </details>
  );
}
