"use client";

// "Ask the data": peek into the two demo tables on the left, build a question
// out of words on the right. Clicking a word opens its choices, and only
// choices that make sense are offered.

import { useEffect, useRef, useState } from "react";

import { Button, ScrollBox } from "@/components/kit";
import { apiFetch } from "@/lib/api";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import {
  DEFAULT_QUESTION,
  MEASURES,
  ORDERS,
  SHOWS,
  SPLITS,
  composeDataRequest,
  ordersFor,
  showsFor,
  splitsFor,
  withChange,
  type Question,
} from "./ask-data";
import { parseDemoData, SAMPLE_TABLES, type DemoTable } from "./demo-tables";

type Slot = "measure" | "split" | "show" | "order";

function Word({
  label,
  open,
  onClick,
  controls,
}: {
  label: string;
  open: boolean;
  onClick: () => void;
  controls: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onClick}
      className={`kit-t kit-focus kit-press mx-0.5 inline-flex min-h-10 items-center rounded-lg border px-3 align-baseline font-display text-[1.6rem] leading-none sm:min-h-9 ${
        open
          ? "border-[color-mix(in_oklab,var(--room)_70%,white)] bg-[color-mix(in_oklab,var(--room)_20%,transparent)] text-foreground"
          : "border-white/20 bg-white/[0.05] text-[color-mix(in_oklab,var(--room)_60%,white)] hover:border-white/40"
      }`}
    >
      {label}
    </button>
  );
}

function TablePeek({ tables }: { tables: DemoTable[] }) {
  const [which, setWhich] = useState(0);
  const t = tables[Math.min(which, tables.length - 1)];
  return (
    <div className="space-y-3">
      <div className="flex gap-2" role="tablist" aria-label="Demo tables">
        {tables.map((x, i) => (
          <button
            key={x.name}
            role="tab"
            type="button"
            aria-selected={i === which}
            onClick={() => setWhich(i)}
            className={`kit-t kit-focus h-9 rounded-lg px-3.5 text-sm ${i === which ? "bg-white/10 text-foreground" : "text-muted hover:text-foreground"}`}
          >
            {x.title}
          </button>
        ))}
      </div>
      <p className="text-[13px] leading-snug text-muted">
        {t.description}
        {t.rowCount ? ` ${t.rowCount.toLocaleString("en-US")} rows` : ""}
        {t.minDate && t.maxDate ? `, from ${t.minDate} to ${t.maxDate}.` : "."}
      </p>
      <ScrollBox label="Sample rows" className="w-0 min-w-full rounded-xl border border-hairline">
        <table className="w-full min-w-[26rem] border-collapse text-[13px]">
          <thead>
            <tr className="bg-white/[0.04] text-left text-muted">
              {t.columns.map((c) => (
                <th key={c.name} scope="col" title={c.description} className="px-3 py-2 font-medium">
                  {c.name.replace(/_/g, " ")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.slice(0, 5).map((r, i) => (
              <tr key={i} className="border-t border-hairline text-foreground">
                {r.map((c, j) => (
                  <td key={j} className="whitespace-nowrap px-3 py-1.5">
                    {c === null ? "" : String(c)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>
      <dl className="grid gap-x-4 gap-y-1 text-[13px] sm:grid-cols-2">
        {t.columns.map((c) => (
          <div key={c.name} className="flex gap-2">
            <dt className="shrink-0 font-medium text-foreground">{c.name.replace(/_/g, " ")}</dt>
            <dd className="text-muted">{c.description}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function DataBench({ busy, onRun, time }: BenchProps) {
  const [q, setQ] = useState<Question>(DEFAULT_QUESTION);
  const [openSlot, setOpenSlot] = useState<Slot | null>(null);
  const [tables, setTables] = useState<DemoTable[]>(SAMPLE_TABLES);
  const [live, setLive] = useState(false);
  const loaded = useRef(false);

  // The real peek, when the server offers it. The built-in sample stays otherwise.
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    apiFetch("/api/v1/demo-data")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: unknown) => {
        const t = parseDemoData(json);
        if (t.length > 0) {
          setTables(t);
          setLive(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const choices: Record<Slot, { id: string; label: string }[]> = {
    measure: MEASURES.map((m) => ({ id: m.id, label: m.label })),
    split: splitsFor(q.measure).map((id) => ({ id, label: SPLITS.find((s) => s.id === id)?.label ?? id })),
    show: showsFor(q.split).map((id) => ({ id, label: SHOWS.find((s) => s.id === id)?.label ?? id })),
    order: ordersFor(q.split).map((id) => ({ id, label: ORDERS.find((o) => o.id === id)?.label ?? id })),
  };
  const labelOf = (slot: Slot) => choices[slot].find((c) => c.id === q[slot])?.label ?? "";
  const toggle = (slot: Slot) => setOpenSlot((cur) => (cur === slot ? null : slot));
  const request = composeDataRequest(q);

  const word = (slot: Slot) => (
    <Word label={labelOf(slot)} open={openSlot === slot} onClick={() => toggle(slot)} controls={`ask-${slot}`} />
  );

  return (
    <div className="space-y-8">
      <BenchSection title="Ask your question" hint="Tap a coloured word to change it.">
        <p className="text-[1.6rem] leading-[2.6rem] text-muted sm:leading-[2.8rem]">
          <span className="font-display">Show me</span> {word("measure")} <span className="font-display">by</span>{" "}
          {word("split")} <span className="font-display">as a</span>{" "}
          <span className="whitespace-nowrap">
            {word("show")}
            <span className="font-display">,</span>
          </span>{" "}
          <span className="whitespace-nowrap">
            {word("order")}
            <span className="font-display">.</span>
          </span>
        </p>
        {openSlot ? (
          <div id={`ask-${openSlot}`} role="group" aria-label="Choices" className="room-rise flex flex-wrap gap-2">
            {choices[openSlot].map((c) => (
              <Button
                key={c.id}
                size="sm"
                variant={q[openSlot] === c.id ? "primary" : "secondary"}
                onClick={() => {
                  setQ((cur) => withChange(cur, { [openSlot]: c.id } as Partial<Question>));
                  setOpenSlot(null);
                }}
              >
                {c.label}
              </Button>
            ))}
          </div>
        ) : null}
      </BenchSection>

      <RunBar label="Ask the data" icon="chart-column" busy={busy} onClick={() => onRun(request)} note={time} />
      <RequestFold text={request} />

      <BenchSection
        title="What is in the data"
        hint={live ? "Two demo tables, read live from the database." : "Two demo tables. Look before you ask."}
      >
        <TablePeek tables={tables} />
      </BenchSection>
    </div>
  );
}
