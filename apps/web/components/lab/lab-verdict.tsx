"use client";

// The verdict and the decision. Two paired bars say how the new playbook did on
// practice emails and on fresh ones, one sentence says the rule, and (when a
// person must decide) two plain buttons say what each one does. Rollback and
// reset live behind "More", each with a confirmation.

import { useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { OverflowMenu, RoomPanel, type OverflowItem } from "@/components/room";

import { formatDelta, scoreDelta } from "./lab-logic";
import {
  VERDICT_RULE,
  countOutcomes,
  verdictHeadline,
  verdictLine,
  type EmailMark,
} from "./lab-story";
import type { CycleBody, Playbook } from "./types";
import type { Note } from "./use-lab";
import { plainError } from "@/lib/plain-error";

const NOTE_STYLE: Record<Note["kind"], string> = {
  ok: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  info: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue",
  limit: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  error: "border-hue-red/30 bg-hue-red/10 text-hue-red",
};

const TONE: Record<string, { text: string; bar: string }> = {
  recommended: { text: "text-hue-green", bar: "bg-hue-green" },
  overfit_warning: { text: "text-hue-amber", bar: "bg-hue-amber" },
  no_gain: { text: "text-muted", bar: "bg-white/50" },
  failed: { text: "text-hue-red", bar: "bg-hue-red" },
};

const score = (n: number | null) => (n === null ? "not run" : String(Math.round(n)));

function PairedBars({
  title,
  hint,
  before,
  after,
  barClass,
}: {
  title: string;
  hint: string;
  before: number | null;
  after: number | null;
  barClass: string;
}) {
  const delta = scoreDelta(after, before);
  const bar = (v: number | null, cls: string) => (
    <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.07]">
      {v !== null ? (
        <div
          className={`h-full w-full origin-left rounded-full ${cls}`}
          style={{ transform: `scaleX(${Math.max(0, Math.min(100, v)) / 100})`, transition: "transform 600ms var(--ease-out)" }}
        />
      ) : null}
    </div>
  );
  return (
    <div role="group" aria-label={`${title}: old ${score(before)}, new ${score(after)} out of 100`}>
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        {delta !== null ? (
          <span className="text-sm tabular-nums text-foreground">
            {formatDelta(delta)} <span className="text-muted">points</span>
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 text-[13px] text-muted">{hint}</p>
      <div className="mt-3 grid grid-cols-[4.5rem_minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-2 text-[13px]">
        <span className="text-muted">Old</span>
        {bar(before, "bg-white/45")}
        <span className="text-right tabular-nums text-foreground">{score(before)}</span>
        <span className="text-foreground">New</span>
        {bar(after, barClass)}
        <span className="text-right tabular-nums text-foreground">{score(after)}</span>
      </div>
    </div>
  );
}

export function LabVerdict({
  cycle,
  candidate,
  decided,
  marks,
  replaying,
  running,
  busy,
  note,
  rollbackTo,
  empty,
  onDismissNote,
  onPromote,
  onReject,
  onRollback,
  onReset,
}: {
  cycle: CycleBody | null;
  /** The playbook this cycle proposed, with its current status. */
  candidate: Playbook | null;
  /** Set once a person has decided on that candidate. */
  decided: "used" | "kept" | null;
  marks: EmailMark[];
  /** A recording is on screen, so nothing may change. */
  replaying: boolean;
  running: boolean;
  busy: boolean;
  note: Note | null;
  rollbackTo: Playbook | null;
  empty: ReactNode;
  onDismissNote: () => void;
  onPromote: (id: string) => void;
  onReject: (id: string) => void;
  onRollback: () => void;
  onReset: () => void;
}) {
  const [confirm, setConfirm] = useState<"rollback" | "reset" | "anyway" | null>(null);

  const finished = !!cycle && cycle.status !== "running";
  const verdict = cycle?.status === "failed" ? "failed" : (cycle?.verdict ?? null);
  const tone = TONE[verdict ?? "no_gain"] ?? TONE.no_gain;
  const waiting = !!candidate && candidate.status === "candidate" && cycle?.candidate_id === candidate.id;
  const locked = running || busy || replaying;
  const overfit = verdict === "overfit_warning";

  const menu: OverflowItem[] = [];
  if (!replaying && !running) {
    if (rollbackTo)
      menu.push({
        label: `Go back to version ${rollbackTo.generation}`,
        icon: "undo",
        hint: "Use the earlier playbook again",
        onSelect: () => setConfirm("rollback"),
      });
    menu.push({
      label: "Reset the lab",
      icon: "refresh",
      tone: "danger",
      hint: "Start again from the first playbook",
      onSelect: () => setConfirm("reset"),
    });
  }

  const actions = menu.length > 0 ? <OverflowMenu label="More" items={menu} /> : undefined;

  if (!finished || !cycle) {
    return (
      <RoomPanel title="The verdict" action={actions}>
        {running ? (
          <p className="text-sm text-muted">
            The verdict appears when the cycle ends. The lab is still working.
          </p>
        ) : (
          empty
        )}
        <Confirmations
          confirm={confirm}
          setConfirm={setConfirm}
          rollbackTo={rollbackTo}
          busy={busy}
          onRollback={onRollback}
          onReset={onReset}
        />
        <NoteBox note={note} onDismiss={onDismissNote} />
      </RoomPanel>
    );
  }

  const s = cycle.scores;
  const counts = countOutcomes(marks);
  const gain = scoreDelta(s.candidate_heldout, s.champion_heldout);
  const failed = verdict === "failed";

  function promote() {
    if (!candidate) return;
    if (overfit && confirm !== "anyway") {
      setConfirm("anyway");
      return;
    }
    setConfirm(null);
    onPromote(candidate.id);
  }

  return (
    <RoomPanel title="The verdict" action={actions}>
      <div data-testid="lab-verdict">
        <p className={`font-display text-[44px] leading-none sm:text-[56px] ${tone.text}`}>{verdictHeadline(verdict)}</p>
        <p className="mt-3 max-w-[60ch] text-base leading-relaxed text-foreground">{verdictLine(verdict)}</p>
        {failed && cycle.error ? (
          <p className="mt-2 max-w-[60ch] text-sm text-muted">What happened: {plainError(cycle.error)}</p>
        ) : null}
        {!failed && counts.measured > 0 ? (
          <p className="mt-2 text-sm text-muted">
            The new playbook did better on {counts.better} of {counts.measured} emails.
          </p>
        ) : null}
      </div>

      {!failed ? (
        <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-10">
          <PairedBars
            title="Practice emails"
            hint="The coach read the mistakes on these."
            before={s.champion_train}
            after={s.candidate_train}
            barClass={tone.bar}
          />
          <PairedBars
            title="Fresh emails"
            hint="The coach never saw these. This is the test that counts."
            before={s.champion_heldout}
            after={s.candidate_heldout}
            barClass={tone.bar}
          />
        </div>
      ) : null}

      <p className="mt-6 max-w-[70ch] text-sm leading-snug text-muted">
        <span className="text-foreground">The rule:</span> {VERDICT_RULE}
        {gain === null ? "" : gain > 0 ? ` This time it gained ${formatDelta(gain).slice(1)}.` : gain < 0 ? ` This time it lost ${formatDelta(gain).slice(1)}.` : " This time it gained nothing."}
      </p>

      <div className="mt-8 border-t border-white/[0.07] pt-6">
        {waiting && candidate ? (
          <div data-tour="decision">
            <h3 className="text-base font-medium text-foreground">Your decision</h3>
            <p className="mt-1 max-w-[60ch] text-sm text-muted">
              Nothing changes until you choose. The team keeps using the old playbook for now.
            </p>
            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <div>
                <Button
                  icon="check"
                  disabled={locked}
                  onClick={promote}
                  className="w-full sm:w-auto"
                >
                  {confirm === "anyway" ? "Use it anyway" : "Use the new version"}
                </Button>
                <p className="mt-2 max-w-[34ch] text-[13px] leading-snug text-muted">
                  The new playbook (version {candidate.generation}) becomes the one the team follows.
                </p>
              </div>
              <div>
                <Button
                  variant="secondary"
                  icon="x"
                  disabled={locked}
                  onClick={() => {
                    setConfirm(null);
                    onReject(candidate.id);
                  }}
                  className="w-full sm:w-auto"
                >
                  Keep the old one
                </Button>
                <p className="mt-2 max-w-[34ch] text-[13px] leading-snug text-muted">
                  The new playbook is put aside. Nothing else changes.
                </p>
              </div>
            </div>
            {confirm === "anyway" ? (
              <p role="alert" className="mt-4 max-w-[62ch] text-[13px] leading-snug text-hue-amber">
                The gain showed on the practice emails but not on the fresh ones, so it may not be real. Press the
                button again if you still want to use it.
              </p>
            ) : null}
            {replaying ? (
              <p className="mt-4 text-[13px] text-muted">
                This is a recording, so these buttons are off. Nothing in the real lab can change from here.
              </p>
            ) : running ? (
              <p className="mt-4 text-[13px] text-muted">The buttons work again when the cycle ends.</p>
            ) : null}
          </div>
        ) : decided ? (
          <p className="flex items-center gap-2 text-sm text-foreground">
            <Icon name="check" className="h-4 w-4 text-hue-green" />
            {decided === "used"
              ? "Decided: the new version is now the one the team follows."
              : "Decided: the old version stays. The new one was put aside."}
          </p>
        ) : failed ? (
          <p className="text-sm text-muted">Nothing was changed. The current playbook is exactly as it was.</p>
        ) : (
          <p className="text-sm text-muted">There is nothing left to decide for this cycle.</p>
        )}
      </div>

      <Confirmations
        confirm={confirm}
        setConfirm={setConfirm}
        rollbackTo={rollbackTo}
        busy={busy}
        onRollback={onRollback}
        onReset={onReset}
      />
      <NoteBox note={note} onDismiss={onDismissNote} />
    </RoomPanel>
  );
}

function Confirmations({
  confirm,
  setConfirm,
  rollbackTo,
  busy,
  onRollback,
  onReset,
}: {
  confirm: "rollback" | "reset" | "anyway" | null;
  setConfirm: (c: null) => void;
  rollbackTo: Playbook | null;
  busy: boolean;
  onRollback: () => void;
  onReset: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // The menu is at the top of the panel, this question at its end: bring it up, or the press seems to do nothing.
  useEffect(() => {
    box.current?.scrollIntoView({ block: "center" });
    box.current?.focus({ preventScroll: true });
  }, [confirm]);
  if (confirm !== "rollback" && confirm !== "reset") return null;
  const isRollback = confirm === "rollback";
  return (
    <div ref={box} tabIndex={-1} role="alertdialog" aria-label="Please confirm" className="kit-focus mt-6 rounded-xl border border-hue-amber/30 bg-hue-amber/[0.07] p-4">
      <p className="text-sm text-foreground">
        {isRollback
          ? `Go back to the earlier playbook${rollbackTo ? ` (version ${rollbackTo.generation})` : ""}? The team will follow it again. The newer one stays in the history.`
          : "Reset the lab? It starts again from the first playbook. Earlier history is archived, not erased."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="danger"
          disabled={busy}
          onClick={() => {
            setConfirm(null);
            if (isRollback) onRollback();
            else onReset();
          }}
        >
          {isRollback ? "Yes, go back" : "Yes, reset"}
        </Button>
        <Button variant="ghost" onClick={() => setConfirm(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function NoteBox({ note, onDismiss }: { note: Note | null; onDismiss: () => void }) {
  if (!note) return null;
  return (
    <div
      role={note.kind === "error" ? "alert" : "status"}
      className={`mt-6 flex items-start justify-between gap-3 rounded-xl border p-3 text-sm ${NOTE_STYLE[note.kind]}`}
    >
      <span>{note.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="kit-focus inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-lg"
      >
        <Icon name="x" className="h-4 w-4" />
      </button>
    </div>
  );
}
