"use client";

import { useState } from "react";

import { Button } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon, type IconName } from "@/components/landing/icons";

import { clip, type EvalCase } from "./logic";

function ExpectationGroup({
  label,
  icon,
  tone,
  items,
}: {
  label: string;
  icon: IconName;
  tone: string;
  items: string[];
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-muted">{label}</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {items.map((text, i) => (
          <li
            key={`${text}-${i}`}
            className={cx("inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs", tone)}
          >
            <Icon name={icon} className="h-3 w-3 shrink-0" />
            <span className="truncate" title={text}>
              {text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CaseCard({
  item,
  index,
  onDelete,
  disabled = false,
}: {
  item: EvalCase;
  /** Position in the list, shown as "Case 3". */
  index: number;
  /** Returns an error message, or null when the case was deleted. */
  onDelete: (caseId: string) => Promise<string | null>;
  disabled?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasAny =
    item.expected_contains.length > 0 || item.forbidden_contains.length > 0 || item.judge_rubric.trim().length > 0;

  async function remove() {
    setBusy(true);
    setError(null);
    const message = await onDelete(item.id);
    setBusy(false);
    if (message) setError(message);
  }

  return (
    <li className="flex flex-col rounded-xl border border-hairline bg-surface-0 p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium tabular-nums text-muted">Case {index + 1}</p>
        {!confirming && (
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            disabled={disabled}
            aria-label={`Delete case ${index + 1}`}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            Delete
          </Button>
        )}
      </div>

      <p className="mt-1 text-sm leading-snug" title={item.input}>
        {clip(item.input, 220)}
      </p>

      <div className="mt-3 space-y-2.5">
        <ExpectationGroup
          label="Must include"
          icon="check"
          tone="border-hue-green/35 bg-hue-green/10 text-ok-soft"
          items={item.expected_contains}
        />
        <ExpectationGroup
          label="Must not include"
          icon="x"
          tone="border-hue-red/40 bg-hue-red/10 text-danger-soft"
          items={item.forbidden_contains}
        />
        {item.judge_rubric.trim() && (
          <div>
            <p className="text-xs font-medium text-muted">Judge rubric</p>
            <p className="mt-1 inline-flex max-w-full items-start gap-1.5 rounded-lg border border-hue-violet/35 bg-hue-violet/10 px-2.5 py-1 text-xs text-hue-violet">
              <Icon name="scale" className="mt-0.5 h-3 w-3 shrink-0" />
              <span title={item.judge_rubric}>{clip(item.judge_rubric.trim(), 160)}</span>
            </p>
          </div>
        )}
        {!hasAny && <p className="text-xs text-muted">No expectations set yet.</p>}
      </div>

      {confirming && (
        <div
          className="mt-3 rounded-lg border border-hue-red/30 bg-hue-red/10 p-3"
          role="group"
          aria-label={`Delete case ${index + 1}`}
        >
          <p className="text-[13px] leading-snug">Delete this case? This cannot be undone.</p>
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger-soft">
              {error}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button variant="danger" size="sm" icon="trash" loading={busy} onClick={remove}>
              {error ? "Try again" : "Delete"}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
