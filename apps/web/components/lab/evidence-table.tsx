"use client";

import { useState } from "react";

import { Panel } from "@/components/dash/panel";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";

import { formatScore } from "./lab-logic";
import type { CaseResult, CycleBody, LabCase, LabState } from "./types";

type Rubric = LabState["rubric"];

function CheckDots({ result, rubric }: { result: CaseResult; rubric: Rubric }) {
  const byId = new Map(result.checks.map((c) => [c.id, c]));
  const list = rubric.length > 0 ? rubric : result.checks.map((c) => ({ id: c.id, label: c.label }));
  return (
    <span className="flex flex-wrap gap-1">
      {list.map((r) => {
        const c = byId.get(r.id);
        const mark = !c ? <Icon name="minus" className="h-3 w-3" /> : c.passed ? <Icon name="check" className="h-3 w-3" /> : <Icon name="x" className="h-3 w-3" />;
        const tone = !c ? "text-muted" : c.passed ? "text-hue-green" : "text-hue-red";
        const word = !c ? "not checked" : c.passed ? "passed" : "failed";
        return (
          <span
            key={r.id}
            title={`${r.label}: ${word}`}
            className={`inline-flex h-5 w-5 items-center justify-center rounded border border-hairline ${tone}`}
          >
            {mark}
            <span className="sr-only">{`${r.label}: ${word}`}</span>
          </span>
        );
      })}
    </span>
  );
}

function ResultCell({
  title,
  result,
  rubric,
}: {
  title: string;
  result: CaseResult | undefined;
  rubric: Rubric;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted sm:hidden">
        {title}
      </span>
      {result ? (
        <>
          <span className="flex items-baseline gap-2">
            <span className="text-base font-semibold tabular-nums">{formatScore(result.score)}</span>
            <span className="text-xs text-muted">
              {result.judge ? `judge ${result.judge.score}/${result.judge.max}` : "no judge score"}
            </span>
          </span>
          <CheckDots result={result} rubric={rubric} />
          {result.error ? <span className="text-xs text-hue-red">{result.error}</span> : null}
        </>
      ) : (
        <span className="text-sm text-muted">not run</span>
      )}
    </div>
  );
}

function ReplyBlock({
  title,
  result,
  rubric,
}: {
  title: string;
  result: CaseResult | undefined;
  rubric: Rubric;
}) {
  const checks = rubric.length > 0 ? rubric : (result?.checks ?? []);
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-hairline bg-black/20 p-3">
      <h4 className="text-xs font-medium text-muted">{title}</h4>
      {result ? (
        <>
          <div className="text-sm">
            <MessageMarkdown text={result.reply || "(no reply)"} />
          </div>
          <ul className="flex flex-col gap-1 text-xs">
            {checks.map((r) => {
              const c = result.checks.find((x) => x.id === r.id);
              return (
                <li key={r.id} className="flex gap-2">
                  <span className={`mt-0.5 shrink-0 ${c?.passed ? "text-hue-green" : c ? "text-hue-red" : "text-muted"}`}>
                    <span className="sr-only">{c ? (c.passed ? "Passed" : "Failed") : "Not checked"}</span>
                    <Icon
                      name={c ? (c.passed ? "check" : "x") : "minus"}
                      className="h-3.5 w-3.5"
                    />
                  </span>
                  <span className="text-muted">{r.label}</span>
                </li>
              );
            })}
          </ul>
          {result.judge?.note ? (
            <p className="text-xs text-muted">Judge: {result.judge.note}</p>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-muted">This version did not answer this email in the cycle.</p>
      )}
    </div>
  );
}

function CaseRow({
  item,
  split,
  champion,
  candidate,
  rubric,
}: {
  item: LabCase;
  split: "train" | "heldout";
  champion: CaseResult | undefined;
  candidate: CaseResult | undefined;
  rubric: Rubric;
}) {
  const [open, setOpen] = useState(false);
  const heldout = split === "heldout";
  return (
    <li
      className={`rounded-lg border ${heldout ? "border-hue-amber/30" : "border-hairline"} bg-surface-2`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid min-h-12 w-full cursor-pointer grid-cols-1 items-start gap-3 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:grid-cols-[minmax(0,1.3fr)_1fr_1fr]"
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex items-center gap-2">
            <Icon
              name={open ? "chevron-down" : "chevron-right"}
              className="h-3.5 w-3.5 shrink-0 text-muted"
            />
            <span className="font-mono text-xs text-muted">{item.id}</span>
            <span className="truncate text-sm font-medium">{item.subject}</span>
          </span>
          <span
            className={`w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${
              heldout
                ? "border-hue-amber/30 bg-hue-amber/10 text-hue-amber"
                : "border-hairline text-muted"
            }`}
          >
            {heldout ? "held-out: the coach never saw these" : "training"}
          </span>
        </span>
        <ResultCell title="Champion" result={champion} rubric={rubric} />
        <ResultCell title="Candidate" result={candidate} rubric={rubric} />
      </button>
      {open ? (
        <div className="flex flex-col gap-3 border-t border-hairline p-3">
          <div className="rounded-lg border border-hairline bg-black/20 p-3">
            <h4 className="text-xs font-medium text-muted">
              Customer email{item.customer ? ` from ${item.customer}` : ""}
            </h4>
            <p className="mt-1 whitespace-pre-wrap text-sm">{item.message}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ReplyBlock title="Champion's reply" result={champion} rubric={rubric} />
            <ReplyBlock title="Candidate's reply" result={candidate} rubric={rubric} />
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Rubric checks per case, champion vs candidate; expand a row for the emails and replies. */
export function EvidenceTable({ cycle, state }: { cycle: CycleBody | null; state: LabState }) {
  const champion = cycle?.case_results?.champion ?? {};
  const candidate = cycle?.case_results?.candidate ?? {};
  const hasAny = Object.keys(champion).length + Object.keys(candidate).length > 0;
  const rows: { item: LabCase; split: "train" | "heldout" }[] = [
    ...state.cases.train.map((item) => ({ item, split: "train" as const })),
    ...state.cases.heldout.map((item) => ({ item, split: "heldout" as const })),
  ];

  return (
    <Panel
      title="Evidence: every email, every check"
      description="A tick means the reply passed that rubric check, a cross means it failed. Open a row to read the email and both replies."
      hue="green"
    >
      {!hasAny ? (
        <p className="text-sm text-muted">
          No scores to show yet. Run a cycle and each email appears here with its checks.
        </p>
      ) : (
        <>
          {state.rubric.length > 0 ? (
            <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
              {state.rubric.map((r, i) => (
                <li key={r.id}>
                  <span className="tabular-nums">{i + 1}</span> {r.label}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="mb-2 hidden grid-cols-[minmax(0,1.3fr)_1fr_1fr] gap-3 px-3 text-xs font-medium text-muted sm:grid">
            <span>Email</span>
            <span>Champion</span>
            <span>Candidate</span>
          </div>
          <ul className="flex flex-col gap-2">
            {rows.map(({ item, split }) => (
              <CaseRow
                key={item.id}
                item={item}
                split={split}
                champion={champion[item.id]}
                candidate={candidate[item.id]}
                rubric={state.rubric}
              />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
