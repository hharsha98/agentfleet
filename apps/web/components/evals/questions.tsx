"use client";

// The questions. Every question is a card in plain words ("The answer
// must mention ..."); the technical name of the check hides under Details.
// Adding one is a sentence you finish.

import { useState } from "react";

import { Button, ChipGroup, Field, Select, TextArea } from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";
import { EmptyRoom, LitCard } from "@/components/room";

import { shortTitle } from "@/components/agents/agent-copy";

import {
  buildCase,
  CHECK_MODES,
  EMPTY_FORM,
  plainChecks,
  STARTER_QUESTIONS,
  type CheckMode,
  type QuestionForm,
} from "./exam-logic";
import type { NewCase } from "./api";
import type { CheckKind, EvalCase } from "./logic";

const CHECK_ICON: Record<CheckKind, IconName> = {
  must_include: "check",
  must_not_include: "shield",
  judge: "scale",
};

const TECH_NAME: Record<CheckKind, string> = {
  must_include: "Contains check (expected_contains)",
  must_not_include: "Forbidden check (forbidden_contains)",
  judge: "Judge check (judge_rubric)",
};

function QuestionCard({
  item,
  index,
  disabled,
  onRemove,
}: {
  item: EvalCase;
  index: number;
  disabled: boolean;
  onRemove: (id: string) => Promise<string | null>;
}) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checks = plainChecks(item);

  async function remove() {
    if (!sure) {
      setSure(true);
      return;
    }
    setBusy(true);
    const message = await onRemove(item.id);
    setBusy(false);
    if (message) setError(message);
    setSure(false);
  }

  return (
    <LitCard className="flex h-full flex-col rounded-xl p-4">
      <div className="flex items-start gap-3">
        <span className="font-display text-[28px] leading-none text-muted tabular-nums" aria-hidden>
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">Question {index + 1}</p>
          <p className="mt-0.5 text-[15px] font-medium leading-snug text-foreground">{shortTitle(item.input, 140)}</p>
        </div>
      </div>

      <ul className="mt-3 space-y-2">
        {checks.map((c) => (
          <li key={c.kind + c.sentence} className="flex items-start gap-2 text-[13px] leading-snug text-muted">
            <Icon name={CHECK_ICON[c.kind]} className="mt-0.5 h-4 w-4 shrink-0 room-ink" />
            <span>{c.sentence}</span>
          </li>
        ))}
      </ul>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
        <details className="text-[13px] text-muted">
          <summary className="kit-focus cursor-pointer rounded px-1 py-2 hover:text-foreground sm:py-1">Details</summary>
          <div className="mt-1 space-y-1 pl-1">
            {checks.map((c) => (
              <p key={c.kind}>{TECH_NAME[c.kind]}</p>
            ))}
            <p className="break-words">The full question: {item.input}</p>
          </div>
        </details>
        <Button
          size="sm"
          variant={sure ? "danger" : "ghost"}
          icon="trash"
          loading={busy}
          disabled={disabled}
          onClick={() => void remove()}
          onBlur={() => setSure(false)}
        >
          {sure ? "Yes, remove" : "Remove"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-danger-soft">
          {error}
        </p>
      ) : null}
    </LitCard>
  );
}

export function AddQuestion({
  onAdd,
  initial,
  onDone,
}: {
  onAdd: (payload: NewCase) => Promise<string | null>;
  initial?: QuestionForm;
  onDone: () => void;
}) {
  const [form, setForm] = useState<QuestionForm>(initial ?? EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mode = CHECK_MODES.find((m) => m.value === form.mode) ?? CHECK_MODES[0];

  async function save() {
    if (busy) return;
    const built = buildCase(form);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setBusy(true);
    setError(null);
    const message = await onAdd(built.payload);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    setForm(EMPTY_FORM);
    onDone();
  }

  return (
    <LitCard className="rounded-xl p-4 sm:p-5" data-tour="add-question">
      <h3 className="text-[15px] font-medium text-foreground">Add your own question</h3>
      <div className="mt-4 space-y-5">
        <Field label="Ask">
          <div className="relative">
            <TextArea
              autoGrow
              maxHeight={200}
              rows={2}
              maxLength={8000}
              value={form.ask}
              placeholder="For example: How long do refunds take?"
              onChange={(e) => setForm((f) => ({ ...f, ask: e.target.value }))}
              className="pb-11"
            />
            <MicButton
              className="absolute bottom-1 right-1 min-h-10 min-w-10 justify-center"
              onTranscript={(t) => setForm((f) => ({ ...f, ask: f.ask ? `${f.ask} ${t}` : t }))}
            />
          </div>
        </Field>

        <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
          <Field label="The answer">
            <Select
              value={form.mode}
              onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value as CheckMode }))}
            >
              {CHECK_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
          {form.mode === "judge" ? (
            <Field label="What a good answer looks like">
              <TextArea
                autoGrow
                maxHeight={160}
                rows={2}
                value={form.rubric}
                placeholder={mode.placeholder}
                onChange={(e) => setForm((f) => ({ ...f, rubric: e.target.value }))}
              />
            </Field>
          ) : (
            <div>
              <p id="add-question-phrases" className="text-sm font-medium">
                These words or phrases
              </p>
              <ChipGroup
                className="mt-1.5"
                labelledBy="add-question-phrases"
                options={[]}
                multi
                allowCustom
                maxCustom={20}
                customPlaceholder={`${mode.placeholder}, then press Enter`}
                value={form.phrases}
                onChange={(phrases) => setForm((f) => ({ ...f, phrases }))}
              />
            </div>
          )}
        </div>

        {error ? (
          <p role="alert" className="rounded-lg border border-hue-red/30 bg-hue-red/10 p-3 text-[13px] text-danger-soft">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button icon="plus" loading={busy} onClick={() => void save()}>
            Add question
          </Button>
          <Button variant="ghost" disabled={busy} onClick={onDone}>
            Cancel
          </Button>
        </div>
      </div>
    </LitCard>
  );
}

export function Questions({
  cases,
  loading,
  error,
  running,
  onRetry,
  onAdd,
  onRemove,
}: {
  cases: EvalCase[];
  loading: boolean;
  error: string | null;
  running: boolean;
  onRetry: () => void;
  onAdd: (payload: NewCase) => Promise<string | null>;
  onRemove: (id: string) => Promise<string | null>;
}) {
  const [adding, setAdding] = useState(false);
  const [seed, setSeed] = useState<QuestionForm | undefined>(undefined);

  function open(form?: QuestionForm) {
    setSeed(form);
    setAdding(true);
  }

  if (loading) {
    return (
      <div aria-busy="true" className="grid gap-3 md:grid-cols-2">
        <div className="h-36 rounded-xl bg-white/[0.04]" />
        <div className="h-36 rounded-xl bg-white/[0.04]" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {error}
        </p>
        <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div>
      {cases.length === 0 && !adding ? (
        <EmptyRoom
          picture="evals"
          title="No questions yet"
          body="An exam needs at least one question. Start with one of these, or write your own."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {STARTER_QUESTIONS.map((s) => (
                <Button key={s.title} variant="secondary" icon="plus" onClick={() => open(s.form)}>
                  {s.title}
                </Button>
              ))}
              <Button variant="ghost" onClick={() => open()}>
                Write my own
              </Button>
            </div>
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {cases.map((c, i) => (
            <li key={c.id} id={`question-${i + 1}`} className="scroll-mt-24">
              <QuestionCard item={c} index={i} disabled={running} onRemove={onRemove} />
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <div className="mt-3">
          <AddQuestion key={seed?.ask ?? "blank"} initial={seed} onAdd={onAdd} onDone={() => setAdding(false)} />
        </div>
      ) : cases.length > 0 ? (
        <Button className="mt-4" variant="secondary" icon="plus" disabled={running} onClick={() => open()}>
          Add your own question
        </Button>
      ) : null}
    </div>
  );
}
