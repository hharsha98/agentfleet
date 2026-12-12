"use client";

import { useState } from "react";

import { BTN_PRIMARY, BTN_SECONDARY, VERDICT_LABEL, VERDICT_PILL } from "./lab-ui";
import { Icon } from "@/components/landing/icons";

import type { Note } from "./use-lab";
import type { CycleBody, Playbook } from "./types";

const NOTE_STYLE: Record<Note["kind"], string> = {
  ok: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  info: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue",
  limit: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  error: "border-hue-red/30 bg-hue-red/10 text-hue-red",
};

/**
 * The human decision: Promote, Reject or Roll back. Sticky at the bottom of
 * the screen on phones while a candidate is waiting. Parent gives it a `key`
 * of the candidate id, so the "Promote anyway?" step resets for a new one.
 */
export function DecisionBar({
  candidate,
  rollbackTo,
  cycle,
  running,
  replaying,
  busy,
  note,
  onDismissNote,
  onPromote,
  onReject,
  onRollback,
}: {
  candidate: Playbook | null;
  /** Where Roll back goes: the champion's parent (see rollbackTarget). */
  rollbackTo: Playbook | null;
  cycle: CycleBody | null;
  running: boolean;
  replaying: boolean;
  busy: boolean;
  note: Note | null;
  onDismissNote: () => void;
  onPromote: (id: string) => void;
  onReject: (id: string) => void;
  onRollback: () => void;
}) {
  const [confirmAnyway, setConfirmAnyway] = useState(false);
  const canRollback = !!rollbackTo;
  if (!candidate && !canRollback && !note) return null;

  const verdict = candidate && cycle?.candidate_id === candidate.id ? cycle.verdict : null;
  const disabled = running || busy || replaying;
  const overfit = verdict === "overfit_warning";

  const promote = () => {
    if (!candidate) return;
    if (overfit && !confirmAnyway) {
      setConfirmAnyway(true);
      return;
    }
    setConfirmAnyway(false);
    onPromote(candidate.id);
  };

  return (
    <section
      aria-label="Your decision"
      className={`flex flex-col gap-3 rounded-xl border border-hairline bg-surface-1 p-4 ${
        candidate ? "sticky bottom-0 z-20 shadow-[var(--e3)] sm:static sm:shadow-none" : ""
      }`}
    >
      {candidate ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight">
              Your decision on G{candidate.generation}
            </h2>
            {verdict ? (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${VERDICT_PILL[verdict] ?? VERDICT_PILL.no_gain}`}
              >
                {VERDICT_LABEL[verdict] ?? verdict}
              </span>
            ) : null}
          </div>
          {verdict && cycle?.verdict_reason ? (
            <p className="text-sm text-muted">{cycle.verdict_reason}</p>
          ) : (
            <p className="text-sm text-muted">
              Nothing ships until you say so. The champion stays in use until you promote this one.
            </p>
          )}
        </div>
      ) : (
        <h2 className="text-base font-semibold tracking-tight">Undo a change</h2>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {candidate ? (
          <>
            <button type="button" disabled={disabled} onClick={promote} className={BTN_PRIMARY}>
              {overfit && confirmAnyway ? "Promote anyway?" : "Promote to champion"}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setConfirmAnyway(false);
                onReject(candidate.id);
              }}
              className={BTN_SECONDARY}
            >
              Reject
            </button>
          </>
        ) : null}
        {rollbackTo ? (
          <button type="button" disabled={disabled} onClick={onRollback} className={BTN_SECONDARY}>
            Roll back to G{rollbackTo.generation}
          </button>
        ) : null}
      </div>

      {overfit && confirmAnyway ? (
        <p role="alert" className="text-xs text-hue-amber">
          The gain showed up on the training emails but not on the held-out ones, so it may not be
          real. Click again if you still want to promote it.
        </p>
      ) : null}
      {replaying ? (
        <p className="text-xs text-muted">
          These buttons are off during a replay: a recording can never change the real lab.
        </p>
      ) : running ? (
        <p className="text-xs text-muted">Available again when the cycle finishes.</p>
      ) : null}

      {note ? (
        <div
          role={note.kind === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-sm ${NOTE_STYLE[note.kind]}`}
        >
          <span>{note.text}</span>
          <button
            type="button"
            onClick={onDismissNote}
            aria-label="Dismiss message"
            className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Icon name="x" className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </section>
  );
}
