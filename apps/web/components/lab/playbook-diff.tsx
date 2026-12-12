"use client";

import { useMemo } from "react";

import { Panel } from "@/components/dash/panel";

import {
  alignDiff,
  countChanges,
  diffLines,
  unmatchedRationale,
  type DiffRow,
} from "./lab-logic";
import type { Playbook } from "./types";

const CELL: Record<string, string> = {
  added: "border-hue-green/30 bg-hue-green/10 text-foreground",
  removed: "border-hue-red/30 bg-hue-red/10 text-foreground/80 line-through decoration-hue-red/50",
  same: "border-transparent text-muted",
};
const MARK: Record<string, string> = { added: "+", removed: "−", same: "" };
const MARK_COLOR: Record<string, string> = {
  added: "text-hue-green",
  removed: "text-hue-red",
  same: "",
};

function Cell({ cell, side }: { cell: DiffRow["left"]; side: "left" | "right" }) {
  if (!cell) {
    // Keep the grid aligned on wide screens; skip the empty half on phones.
    return <div aria-hidden className="hidden rounded-md border border-dashed border-hairline sm:block" />;
  }
  return (
    <div
      className={`flex gap-2 rounded-md border px-3 py-2 text-sm leading-snug ${CELL[cell.kind]}`}
      data-side={side}
      data-kind={cell.kind}
    >
      <span aria-hidden className={`w-3 shrink-0 font-mono ${MARK_COLOR[cell.kind]}`}>
        {MARK[cell.kind]}
      </span>
      <span className="min-w-0 break-words">
        {cell.kind === "added" ? <span className="sr-only">Added: </span> : null}
        {cell.kind === "removed" ? <span className="sr-only">Removed: </span> : null}
        {cell.text}
      </span>
    </div>
  );
}

function Section({ title, rows }: { title: string; rows: DiffRow[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-medium text-muted">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted">Nothing here.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row, i) => (
            <li key={i} className="flex flex-col gap-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Cell cell={row.left} side="left" />
                <Cell cell={row.right} side="right" />
              </div>
              {row.why ? (
                <p className="ml-1 border-l-2 border-hue-green/50 pl-3 text-xs text-muted">
                  <span className="font-medium text-hue-green">Coach&apos;s reason:</span> {row.why}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * Side-by-side playbook diff. `before` is the parent (usually the champion),
 * `after` the generation being looked at. Added lines are green, removed red,
 * unchanged dim, and each change carries the coach's own reason.
 */
export function PlaybookDiff({
  before,
  after,
  missingNote,
}: {
  before: Playbook | null;
  after: Playbook | null;
  missingNote?: string | null;
}) {
  const { ruleRows, checkRows, notes, changes } = useMemo(() => {
    if (!after) return { ruleRows: [], checkRows: [], notes: [], changes: 0 };
    const rationale = after.rationale ?? [];
    const ruleRows = alignDiff(diffLines(before?.rules ?? after.rules, after.rules), rationale);
    const checkRows = alignDiff(
      diffLines(before?.checklist ?? after.checklist, after.checklist),
      rationale,
    );
    return {
      ruleRows,
      checkRows,
      notes: unmatchedRationale([ruleRows, checkRows], rationale),
      changes: countChanges(ruleRows) + countChanges(checkRows),
    };
  }, [before, after]);

  const description = !after
    ? "Pick a generation to see what changed."
    : before
      ? `What the Coach changed between G${before.generation} and G${after.generation}.`
      : `G${after.generation} is the starting playbook, so there is nothing to compare it with.`;

  return (
    <Panel title="The playbook: what changed" description={description} hue="green">
      {!after ? (
        <p className="text-sm text-muted">
          {missingNote ?? "Run a cycle, or pick a generation above, to see its playbook."}
        </p>
      ) : (
        <div className="flex flex-col gap-5">
          {before ? (
            <div className="hidden grid-cols-2 gap-2 text-xs font-medium sm:grid">
              <span className="flex flex-wrap gap-x-3 text-muted">
                <span>G{before.generation}</span>
                <span>{before.status}</span>
              </span>
              <span className="flex flex-wrap gap-x-3 text-foreground">
                <span>G{after.generation}</span>
                <span>{after.status}</span>
                <span className="tabular-nums">
                  {changes} {changes === 1 ? "change" : "changes"}
                </span>
              </span>
            </div>
          ) : null}
          <Section title="Rules" rows={ruleRows} />
          <Section title="Checklist" rows={checkRows} />
          {notes.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted">
                More notes from the Coach
              </h3>
              <ul className="flex flex-col gap-1.5 text-xs text-muted">
                {notes.map((n, i) => (
                  <li key={i} className="border-l-2 border-hue-green/50 pl-3">
                    <span className="text-foreground/90">{n.text}</span>, {n.why}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
