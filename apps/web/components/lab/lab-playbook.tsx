"use client";

// "What the coach changed": two playbooks side by side in words. Lines are
// marked Added, Removed, Changed or Kept, and every change can say why the
// coach made it.

import { useState } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import { EmptyRoom, RoomPanel } from "@/components/room";

import { changeCount, playbookSections, statusWord, type ChangeKind, type PlaybookRow } from "./lab-story";
import type { Playbook } from "./types";

const KIND: Record<ChangeKind, { word: string; icon: IconName; chip: string }> = {
  added: { word: "Added", icon: "plus", chip: "border-hue-green/35 bg-hue-green/10 text-hue-green" },
  removed: { word: "Removed", icon: "minus", chip: "border-hue-red/35 bg-hue-red/10 text-hue-red" },
  changed: { word: "Changed", icon: "pencil", chip: "border-hue-amber/35 bg-hue-amber/10 text-hue-amber" },
  kept: { word: "Kept", icon: "check", chip: "border-white/12 bg-white/[0.04] text-muted" },
};

function Row({ row, showWhy }: { row: PlaybookRow; showWhy: boolean }) {
  const [open, setOpen] = useState(false);
  const meta = KIND[row.kind];
  const why = showWhy || open;
  return (
    <li className="flex gap-3 border-t border-white/[0.07] py-3 first:border-t-0">
      <span
        className={`mt-0.5 inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-xs ${meta.chip}`}
      >
        <Icon name={meta.icon} className="h-3 w-3" />
        {meta.word}
      </span>
      <div className="min-w-0 flex-1">
        {row.oldText ? (
          <p className="text-[13px] leading-snug text-muted line-through decoration-white/30">{row.oldText}</p>
        ) : null}
        <p className={`text-[15px] leading-snug ${row.kind === "kept" ? "text-muted" : "text-foreground"} ${row.kind === "removed" ? "line-through decoration-white/30" : ""}`}>
          {row.text}
        </p>
        {row.why ? (
          <>
            <button
              type="button"
              aria-expanded={why}
              onClick={() => setOpen((v) => !v)}
              className="kit-t kit-focus mt-1.5 inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-md text-[13px] text-muted hover:text-foreground sm:min-h-8"
            >
              <Icon name="chevron-down" className={`h-3.5 w-3.5 ${why ? "rotate-180" : ""}`} />
              Why the coach changed this
            </button>
            {why ? <p className="max-w-[62ch] pb-1 text-[13px] leading-snug text-foreground/80">{row.why}</p> : null}
          </>
        ) : null}
      </div>
    </li>
  );
}

export function LabPlaybook({
  before,
  after,
  note,
}: {
  before: Playbook | null;
  after: Playbook | null;
  /** Something is missing from the data and the page says so kindly. */
  note: string | null;
}) {
  const [allWhy, setAllWhy] = useState(false);
  const [showKept, setShowKept] = useState(false);

  if (!after) {
    return (
      <RoomPanel title="What the coach changed">
        <EmptyRoom
          picture="lab"
          title="No new playbook yet"
          body="After a cycle, the coach's new playbook shows up here, next to the old one, with every change explained."
        />
      </RoomPanel>
    );
  }

  const sections = playbookSections(before, after);
  const changes = changeCount(sections);
  const first = !before;
  const hasWhy = sections.some((s) => s.rows.some((r) => r.why));

  return (
    <RoomPanel
      title={first ? `The starting playbook, version ${after.generation}` : `Version ${after.generation} compared with version ${before.generation}`}
      hint={
        first
          ? "These are the instructions the team started with. Nothing has been changed yet."
          : `${changes === 0 ? "Nothing changed." : `${changes} change${changes === 1 ? "" : "s"}.`} Version ${after.generation} is ${statusWord(after.status).toLowerCase()}.`
      }
      action={
        <div className="flex flex-wrap justify-end gap-x-3">
          {hasWhy ? (
            <button
              type="button"
              aria-pressed={allWhy}
              onClick={() => setAllWhy((v) => !v)}
              className="kit-t kit-focus inline-flex min-h-10 cursor-pointer items-center rounded-md px-1 text-[13px] text-muted hover:text-foreground sm:min-h-8"
            >
              {allWhy ? "Hide the reasons" : "Show every reason"}
            </button>
          ) : null}
          {!first ? (
            <button
              type="button"
              aria-pressed={showKept}
              onClick={() => setShowKept((v) => !v)}
              className="kit-t kit-focus inline-flex min-h-10 cursor-pointer items-center rounded-md px-1 text-[13px] text-muted hover:text-foreground sm:min-h-8"
            >
              {showKept ? "Hide unchanged lines" : "Show unchanged lines"}
            </button>
          ) : null}
        </div>
      }
    >
      {note ? <p className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm text-muted">{note}</p> : null}
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
        {sections.map((s) => {
          const rows = first || showKept ? s.rows : s.rows.filter((r) => r.kind !== "kept");
          const kept = s.rows.length - s.rows.filter((r) => r.kind !== "kept").length;
          return (
            <div key={s.id}>
              <h3 className="text-sm font-medium text-foreground">{s.title}</h3>
              {rows.length === 0 ? (
                <p className="mt-3 text-sm text-muted">
                  {s.rows.length === 0 ? "None yet." : `No changes here. ${kept} unchanged.`}
                </p>
              ) : (
                <ul className="mt-2" aria-label={s.title}>
                  {rows.map((r, i) => (
                    <Row key={`${r.kind}-${i}-${r.text}`} row={r} showWhy={allWhy} />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </RoomPanel>
  );
}
