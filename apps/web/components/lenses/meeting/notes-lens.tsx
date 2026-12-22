"use client";

import { useMemo, useState } from "react";

import { CopyButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import type { LensProps } from "../types";
import { capitalFirst } from "../shared/sentence";
import { crmStatus, parseCrm, parseNotes, toChecklist } from "./notes";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-hairline bg-[#14141b] p-5">
      <h3 className="font-display text-2xl text-foreground">{title}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function NotesLens({ run }: LensProps) {
  const notes = useMemo(() => parseNotes(run.answer), [run.answer]);
  const crm = useMemo(() => parseCrm(run.answer), [run.answer]);
  const status = useMemo(() => crmStatus(run.steps), [run.steps]);
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  if (!notes && !crm) return null;

  const toggle = (i: number) =>
    setDone((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <div className="@container space-y-4">
      {crm ? (
        <>
          <div className="grid gap-3 @xl:grid-cols-2">
            {crm.cards.map((c) => (
              <Block key={c.title} title={c.title}>
                <ul className="space-y-2">
                  {c.items.map((it, i) => (
                    <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-foreground">
                      <span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-white/40" />
                      {capitalFirst(it)}
                    </li>
                  ))}
                </ul>
              </Block>
            ))}
          </div>
          {status ? (
            <p role="status" className="flex items-center gap-2 text-[13.5px] text-muted">
              <Icon name="info" className="h-4 w-4 shrink-0" />
              {status}
            </p>
          ) : null}
        </>
      ) : null}
      {notes && notes.decisions.length > 0 ? (
        <Block title="Decisions">
          <ul className="space-y-2.5">
            {notes.decisions.map((d, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-foreground">
                <Icon name="check" className="mt-1 h-4 w-4 shrink-0 text-hue-green" />
                {d}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}

      {notes && notes.actions.length > 0 ? (
        <Block title="Action items">
          <ul className="space-y-1">
            {notes.actions.map((a, i) => (
              <li key={i}>
                <label className="flex min-h-10 cursor-pointer items-start gap-3 rounded-lg px-1 py-2 hover:bg-white/[0.04]">
                  <input type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--room,#5b8def)]" />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[15px] leading-relaxed ${done.has(i) ? "text-muted line-through" : "text-foreground"}`}>{a.text}</span>
                    {a.owner || a.due ? (
                      <span className="mt-1 flex flex-wrap gap-1.5">
                        {a.owner ? <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[12.5px] text-foreground"><Icon name="user" className="h-3 w-3" />{a.owner}</span> : null}
                        {a.due ? <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[12.5px] text-foreground"><Icon name="calendar" className="h-3 w-3" />{a.due}</span> : null}
                      </span>
                    ) : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <CopyButton text={toChecklist(notes, done)} label="Copy as checklist" />
            <span className="text-[12.5px] text-muted">
              {done.size} of {notes.actions.length} done. Ticks stay on this page only.
            </span>
          </div>
        </Block>
      ) : null}

      {notes && notes.questions.length > 0 ? (
        <Block title="Open questions">
          <ul className="space-y-2.5">
            {notes.questions.map((q, i) => (
              <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-foreground">
                <Icon name="info" className="mt-1 h-4 w-4 shrink-0 text-hue-amber" />
                {q}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
    </div>
  );
}
