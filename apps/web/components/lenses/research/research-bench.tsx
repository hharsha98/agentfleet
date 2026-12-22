"use client";

import { useState } from "react";

import { Button, Chip, Field, Segmented, TextArea, TextInput } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { LitButton } from "@/components/room/lit";

import { BenchSection, RequestFold, RunBar } from "../shared/bench-parts";
import type { BenchProps } from "../types";
import {
  DEFAULT_ITEMS,
  DEFAULT_QUESTIONS,
  DEPTHS,
  MAX_ITEMS,
  OUTPUTS,
  RECENCY,
  checkPage,
  composeResearchRequest,
  kindFor,
  type DepthId,
  type OutputId,
  type RecencyId,
} from "./evidence";

export function ResearchBench({ slug, busy, onRun }: BenchProps & { slug: string }) {
  const kind = kindFor(slug);
  const [question, setQuestion] = useState(DEFAULT_QUESTIONS[slug] ?? DEFAULT_QUESTIONS["deep-research"]);
  const [output, setOutput] = useState<OutputId>("report");
  const [depth, setDepth] = useState<DepthId>("normal");
  const [recency, setRecency] = useState<RecencyId>("any");
  const [items, setItems] = useState<string[]>(DEFAULT_ITEMS[kind]);
  const [draft, setDraft] = useState("");

  const draftCheck = kind === "pages" && draft.trim() ? checkPage(draft) : null;
  const canAdd = draft.trim().length > 1 && items.length < MAX_ITEMS && (kind !== "pages" || draftCheck?.ok);
  const add = () => {
    if (!canAdd) return;
    setItems((cur) => [...cur, kind === "pages" ? checkPage(draft).url : draft.trim()]);
    setDraft("");
  };
  const request = composeResearchRequest(slug, { question, output, depth, recency, items });

  return (
    <div className="space-y-7">
      <BenchSection title="What do you want to find out?">
        <Field label="Your question" className="[&>label]:sr-only">
          <TextArea value={question} rows={2} autoGrow maxHeight={200} maxLength={400} onChange={(e) => setQuestion(e.target.value)} className="font-display !text-[1.4rem] !leading-snug" />
        </Field>
      </BenchSection>

      {kind !== "plain" ? (
        <BenchSection
          title={kind === "companies" ? "Which companies?" : "Which pages?"}
          hint={kind === "companies" ? "Add up to three." : "Add up to three web addresses."}
        >
          <ul className="flex flex-wrap gap-2">
            {items.map((it) => (
              <li key={it}>
                <button
                  type="button"
                  onClick={() => setItems((cur) => cur.filter((x) => x !== it))}
                  aria-label={`Remove ${it}`}
                  className="kit-t kit-focus kit-press inline-flex h-10 max-w-full items-center gap-2 rounded-full border border-hairline bg-[#14141b] pl-3.5 pr-3 text-sm text-foreground hover:border-white/30"
                >
                  <span className="truncate">{it}</span>
                  <Icon name="x" className="h-3.5 w-3.5 shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
          {items.length < MAX_ITEMS ? (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextInput
                  value={draft}
                  maxLength={120}
                  aria-label={kind === "companies" ? "Add a company" : "Add a web address"}
                  placeholder={kind === "companies" ? "A company name" : "example.com/page"}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      add();
                    }
                  }}
                />
                {draftCheck ? (
                  <p className={`mt-1.5 flex items-center gap-1.5 text-[13px] ${draftCheck.ok ? "text-hue-green" : "text-hue-amber"}`}>
                    <Icon name={draftCheck.ok ? "check" : "alert-triangle"} className="h-3.5 w-3.5" />
                    {draftCheck.ok ? "That address looks fine." : "That does not look like a web address yet."}
                  </p>
                ) : null}
              </div>
              <Button variant="secondary" icon="plus" disabled={!canAdd} onClick={add}>
                Add
              </Button>
            </div>
          ) : null}
        </BenchSection>
      ) : null}

      <BenchSection title="What should it end in?">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {OUTPUTS.map((o) => (
            <LitButton
              key={o.id}
              selected={output === o.id}
              onClick={() => setOutput(o.id)}
              className="flex min-h-[5.5rem] flex-col items-center justify-center gap-2 px-3 py-3 text-sm font-medium text-foreground"
            >
              <Icon name={o.icon} className="h-6 w-6" />
              {o.label}
            </LitButton>
          ))}
        </div>
      </BenchSection>

      <BenchSection title="How deep?">
        <Segmented ariaLabel="How deep" value={depth} onChange={(v) => setDepth(v as DepthId)} options={DEPTHS.map((d) => ({ value: d.id, label: d.label }))} />
      </BenchSection>

      <BenchSection title="Only sources from">
        <div className="flex flex-wrap gap-2">
          {RECENCY.map((r) => (
            <Chip key={r.id} selected={recency === r.id} onClick={() => setRecency(r.id)}>
              {r.label}
            </Chip>
          ))}
        </div>
      </BenchSection>

      <div className="space-y-3">
        <RunBar label="Start the research" icon="search" busy={busy} disabled={question.trim().length < 5} onClick={() => onRun(request)} />
        <RequestFold text={request} />
      </div>
    </div>
  );
}
