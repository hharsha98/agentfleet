"use client";

// "What it is learning": the eight test emails as small envelopes. Each shows
// its mark before and after (a check when it improved). Pressing one opens the
// email, the old reply, the new reply and why each was marked as it was.

import { useMemo, useRef, useState } from "react";

import { ScrollBox, Toggle } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton, RoomPanel } from "@/components/room";

import {
  checkRows,
  compareReplies,
  countOutcomes,
  outcomeOf,
  shortSubject,
  type EmailMark,
  type Outcome,
  type Seg,
} from "./lab-story";
import type { CaseResult, CycleBody, LabCase, LabState } from "./types";

const whole = (n: number | null) => (n === null ? "-" : String(Math.round(n)));

const OUTCOME_WORD: Record<Outcome, string> = {
  better: "Got better",
  same: "No change",
  worse: "Got worse",
  pending: "Not marked yet",
};

function OutcomeIcon({ outcome }: { outcome: Outcome }) {
  if (outcome === "better") return <Icon name="check" className="h-4 w-4 text-hue-green" />;
  if (outcome === "worse") return <Icon name="x" className="h-4 w-4 text-hue-red" />;
  if (outcome === "same") return <Icon name="minus" className="h-4 w-4 text-muted" />;
  return <span aria-hidden className="block h-1.5 w-1.5 rounded-full bg-white/25" />;
}

function Envelope({
  c,
  mark,
  selected,
  onPick,
}: {
  c: LabCase;
  mark: EmailMark;
  selected: boolean;
  onPick: () => void;
}) {
  const outcome = outcomeOf(mark);
  const who = c.customer ?? c.id;
  return (
    <LitButton
      selected={selected}
      onClick={onPick}
      aria-label={`${who}: ${shortSubject(c.subject, 60)}. ${outcome === "pending" ? "" : `Before ${whole(mark.before)}, after ${whole(mark.after)}. `}${OUTCOME_WORD[outcome]}`}
      className="flex min-h-[4.25rem] w-full items-center gap-3 rounded-xl px-3.5 py-3"
    >
      <span
        aria-hidden
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04]"
      >
        <Icon name="mail" className="h-[18px] w-[18px] room-ink" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{who}</span>
        <span className="block truncate text-[13px] text-muted">{c.subject}</span>
      </span>
      {mark.before === null && mark.after === null ? null : (
        <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums" aria-hidden>
          <span className={mark.before === null ? "text-muted" : "text-foreground"}>{whole(mark.before)}</span>
          <Icon name="arrow-right" className="h-3 w-3 text-muted" />
          <span className={mark.after === null ? "text-muted" : "text-foreground"}>{whole(mark.after)}</span>
          <OutcomeIcon outcome={outcome} />
        </span>
      )}
    </LitButton>
  );
}

function Words({ segs, tone }: { segs: Seg[]; tone: "old" | "new" }) {
  return (
    <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
      {segs.map((s, i) =>
        s.changed ? (
          <mark
            key={i}
            className={
              tone === "old"
                ? "rounded bg-hue-red/15 px-0.5 text-foreground line-through decoration-hue-red/70"
                : "rounded bg-hue-green/15 px-0.5 text-foreground underline decoration-hue-green/70 underline-offset-2"
            }
          >
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}{" "}
    </p>
  );
}

/** The two replies as two letters: clean text first, the marked changes one switch away. */
function Letters({ oldReply, newReply, mark }: { oldReply: string; newReply: string; mark: EmailMark }) {
  const [marked, setMarked] = useState(false);
  const diff = useMemo(() => (marked ? compareReplies(oldReply, newReply) : null), [marked, oldReply, newReply]);
  const outcome = outcomeOf(mark);
  const letters = [
    { title: "The old reply", by: "current playbook", text: oldReply, segs: diff?.before, tone: "old" as const, score: mark.before, ink: "text-foreground" },
    {
      title: "The new reply",
      by: "new playbook",
      text: newReply,
      segs: diff?.after,
      tone: "new" as const,
      score: mark.after,
      ink: outcome === "better" ? "text-hue-green" : outcome === "worse" ? "text-hue-red" : "text-foreground",
    },
  ];
  return (
    <div className="mt-6">
      <div className="grid gap-4 md:grid-cols-2">
        {letters.map((l) => (
          <div key={l.tone} className="flex flex-col rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-sm font-medium text-foreground">
                {l.title} <span className="block text-[13px] font-normal text-muted">{l.by}</span>
              </h4>
              {l.score !== null ? (
                <p className="shrink-0 text-right leading-none">
                  <span className={`font-display text-[28px] tabular-nums ${l.ink}`}>{whole(l.score)}</span>
                  <span className="ml-1 text-xs text-muted">of 100</span>
                </p>
              ) : null}
            </div>
            <div className="mt-3 border-t border-white/[0.07] pt-3">
              {l.segs ? (
                <Words segs={l.segs} tone={l.tone} />
              ) : (
                <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90">{l.text.trim()}</p>
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Toggle checked={marked} onChange={setMarked} label="Mark what changed" />
        {marked ? <p className="text-[13px] text-muted">Struck-through words were dropped. Underlined words are new.</p> : null}
      </div>
    </div>
  );
}

function Mark({ value }: { value: boolean | null }) {
  if (value === null) return <span className="text-muted">not checked</span>;
  return value ? (
    <span className="inline-flex items-center gap-1 text-hue-green">
      <Icon name="check" className="h-3.5 w-3.5" /> yes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-hue-red">
      <Icon name="x" className="h-3.5 w-3.5" /> no
    </span>
  );
}

function EmailDetail({
  c,
  mark,
  oldResult,
  newResult,
  rubric,
}: {
  c: LabCase;
  mark: EmailMark;
  oldResult: CaseResult | undefined;
  newResult: CaseResult | undefined;
  rubric: LabState["rubric"];
}) {
  const hasReplies = !!oldResult?.reply && !!newResult?.reply;
  const rows = checkRows(rubric, oldResult, newResult);
  const outcome = outcomeOf(mark);
  return (
    <div data-testid="email-detail">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-display text-[26px] leading-tight text-foreground">{c.subject}</h3>
        <p className="text-sm text-muted">
          {OUTCOME_WORD[outcome]}
          {outcome === "pending" ? "" : `: ${whole(mark.before)} to ${whole(mark.after)} out of 100`}
        </p>
      </div>
      <p className="mt-1 text-[13px] text-muted">From {c.customer ?? "a customer"}</p>
      <blockquote className="mt-3 max-w-[70ch] border-l-2 border-white/15 pl-4 text-[15px] leading-relaxed text-foreground/90">
        {c.message}
      </blockquote>

      {hasReplies ? (
        <Letters oldReply={oldResult!.reply} newReply={newResult!.reply} mark={mark} />
      ) : (
        <p className="mt-6 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-muted">
          The two replies appear here when the cycle has finished.
        </p>
      )}

      {rows.length > 0 ? (
        <div className="mt-6">
          <h4 className="text-sm font-medium text-foreground">Why it was marked this way</h4>
          <p className="mt-1 text-[13px] text-muted">Each mark comes from yes or no questions about the reply.</p>
          <ScrollBox label="Question by question" className="mt-3">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="text-[13px] text-muted">
                  <th scope="col" className="pb-2 pr-3 font-normal">
                    Question
                  </th>
                  <th scope="col" className="w-24 pb-2 pr-3 font-normal">
                    Old reply
                  </th>
                  <th scope="col" className="w-24 pb-2 font-normal">
                    New reply
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-white/[0.07]">
                    <td className="py-2 pr-3 text-foreground/90">{r.label}</td>
                    <td className="py-2 pr-3">
                      <Mark value={r.before} />
                    </td>
                    <td className="py-2">
                      <Mark value={r.after} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
          {newResult?.judge?.note ? (
            <p className="mt-3 text-[13px] leading-snug text-muted">
              A short AI judgement of tone and clarity said: {newResult.judge.note}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function LabEmails({
  state,
  cycle,
  marks,
}: {
  state: LabState;
  cycle: CycleBody | null;
  marks: EmailMark[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const counts = countOutcomes(marks);
  const markOf = new Map(marks.map((m) => [m.caseId, m]));
  const everyCase = [...state.cases.train, ...state.cases.heldout];

  // Show the email that improved the most when nothing is picked yet.
  const fallback = (() => {
    let best: EmailMark | null = null;
    for (const m of marks) {
      if (m.before === null || m.after === null) continue;
      if (!best || m.after - m.before > (best.after ?? 0) - (best.before ?? 0)) best = m;
    }
    return best?.caseId ?? everyCase[0]?.id ?? null;
  })();
  const openId = picked && markOf.has(picked) ? picked : fallback;
  const open = everyCase.find((c) => c.id === openId) ?? null;

  function pick(id: string) {
    setPicked(id);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() =>
        detailRef.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }),
      );
    }
  }

  const groups: { title: string; hint: string; list: LabCase[] }[] = [
    { title: "Practice emails", hint: "The coach reads the mistakes made on these.", list: state.cases.train },
    { title: "Fresh emails", hint: "Kept secret from the coach. They show if the gain is real.", list: state.cases.heldout },
  ];

  const summary =
    counts.measured === 0
      ? "No email has been marked yet."
      : cycle && cycle.status !== "running"
        ? `Better on ${counts.better} of ${counts.measured} emails.`
        : `${counts.measured} marked so far, ${counts.better} better.`;

  return (
    <RoomPanel
      title="What it is learning"
      hint={
        <>
          The task: write a correct reply to every customer email. The customers belong to {state.task.company}.
        </>
      }
      action={<p className="text-sm text-foreground">{summary}</p>}
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10">
        <div className="flex min-w-0 flex-col gap-6">
          {groups.map((g) => (
            <div key={g.title}>
              <h3 className="text-sm font-medium text-foreground">{g.title}</h3>
              <p className="mt-0.5 text-[13px] text-muted">{g.hint}</p>
              <div className="mt-3 flex flex-col gap-2">
                {g.list.map((c) => {
                  const mark = markOf.get(c.id);
                  if (!mark) return null;
                  return <Envelope key={c.id} c={c} mark={mark} selected={c.id === openId} onPick={() => pick(c.id)} />;
                })}
              </div>
            </div>
          ))}
          {counts.measured > 0 ? (
            <p className="text-xs text-muted">The first number is the old playbook, the second the new one.</p>
          ) : null}
        </div>
        <div ref={detailRef} className="min-w-0 scroll-mt-24 lg:border-l lg:border-white/[0.07] lg:pl-10">
          {open && openId && markOf.get(openId) ? (
            <EmailDetail
              c={open}
              mark={markOf.get(openId)!}
              oldResult={cycle?.case_results?.champion?.[openId]}
              newResult={cycle?.case_results?.candidate?.[openId]}
              rubric={state.rubric}
            />
          ) : (
            <p className="text-sm text-muted">Pick an email to see how its reply changed.</p>
          )}
        </div>
      </div>
    </RoomPanel>
  );
}
