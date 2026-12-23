"use client";

import { useId, useState, type ComponentProps } from "react";

import { Icon } from "@/components/landing/icons";

import { addChip, cx, toggleChip } from "./kit-logic";

export type ChipProps = Omit<ComponentProps<"button">, "ref"> & {
  selected?: boolean;
};

// Pills are for chips and status only. A chip is a toggle button.
export function Chip({ selected = false, className, children, type = "button", ...rest }: ChipProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-pressed={selected}
      className={cx(
        "kit-t kit-focus kit-press inline-flex min-h-10 items-center gap-1.5 rounded-[20px] border px-3.5 py-1.5 text-left text-sm leading-snug sm:min-h-8 sm:px-3 sm:py-1 sm:text-[13px]",
        "disabled:cursor-not-allowed disabled:opacity-45",
        selected
          ? "border-accent bg-accent/15 text-foreground"
          : "border-hairline bg-surface-1 text-muted hover:border-white/20 hover:text-foreground",
        className,
      )}
    >
      {selected ? <Icon name="check" className="h-3.5 w-3.5 text-[var(--accent-soft)]" /> : null}
      {children}
    </button>
  );
}

export type ChipOption = string | { value: string; label: string };

export type ChipGroupProps = {
  options: ChipOption[];
  value: string[];
  onChange: (value: string[]) => void;
  /** Several chips can be on at once. Default is single select. */
  multi?: boolean;
  /** Shows a small input. Enter adds the text as a new chip (already on). */
  allowCustom?: boolean;
  /** Most custom chips allowed. Default 5. */
  maxCustom?: number;
  customPlaceholder?: string;
  labelledBy?: string;
  ariaLabel?: string;
  className?: string;
};

export function ChipGroup({
  options,
  value,
  onChange,
  multi = false,
  allowCustom = false,
  maxCustom = 5,
  customPlaceholder = "Add your own and press Enter",
  labelledBy,
  ariaLabel,
  className,
}: ChipGroupProps) {
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const noteId = useId();
  const normalized = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  const known = new Set(normalized.map((o) => o.value));
  // Custom chips are simply selected values that are not in `options`.
  const customs = value.filter((v) => !known.has(v));

  function submit() {
    const result = addChip(customs, draft, maxCustom);
    if (!result.added) {
      if (result.reason === "max") setNote(`You can add up to ${maxCustom} of your own.`);
      else if (result.reason === "duplicate") setNote("That one is already there.");
      return;
    }
    const added = result.list[result.list.length - 1];
    setNote("");
    setDraft("");
    onChange(multi ? [...value, added] : [added]);
  }

  return (
    <div className={className}>
      <div
        role="group"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        className="flex flex-wrap gap-2"
      >
        {normalized.map((o) => (
          <Chip
            key={o.value}
            selected={value.includes(o.value)}
            onClick={() => onChange(toggleChip(value, o.value, multi))}
          >
            {o.label}
          </Chip>
        ))}
        {customs.map((c) => (
          <Chip key={`custom:${c}`} selected onClick={() => onChange(value.filter((v) => v !== c))}>
            {c}
            <span className="sr-only"> (your own, press to remove)</span>
            <Icon name="x" className="h-3.5 w-3.5 text-muted" />
          </Chip>
        ))}
      </div>
      {allowCustom ? (
        <div className="mt-3">
          <input
            type="text"
            value={draft}
            maxLength={40}
            placeholder={customPlaceholder}
            aria-label="Add your own option"
            aria-describedby={noteId}
            onChange={(e) => {
              setDraft(e.target.value);
              if (note) setNote("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            className="kit-t kit-focus-inset h-10 w-full max-w-sm rounded-lg border border-hairline bg-surface-0 px-3 text-base text-foreground placeholder:text-zinc-500 sm:text-sm"
          />
          <p id={noteId} aria-live="polite" className="mt-1.5 min-h-4 text-xs text-muted">
            {note}
          </p>
        </div>
      ) : null}
    </div>
  );
}
