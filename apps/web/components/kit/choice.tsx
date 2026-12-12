"use client";

import { useRef, type KeyboardEvent } from "react";

import { HUE_CLASSES, Icon, type Hue, type IconName } from "@/components/landing/icons";

import { cx, nextRadioIndex } from "./kit-logic";

export type ChoiceOption = {
  value: string;
  title: string;
  description?: string;
  icon?: IconName;
  hue?: Hue;
  meta?: string;
  disabled?: boolean;
};

export type ChoiceGridProps = {
  options: ChoiceOption[];
  value: string | null;
  onChange: (value: string) => void;
  /** Columns from the sm breakpoint up. Phones always get 1. */
  columns?: 2 | 3;
  /** Visible label elsewhere on the page: pass its element id. */
  labelledBy?: string;
  /** Or a plain text label for screen readers. */
  ariaLabel?: string;
  className?: string;
};

// Static strings so Tailwind can see them.
const COLS = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
} as const;

export function ChoiceGrid({
  options,
  value,
  onChange,
  columns = 2,
  labelledBy,
  ariaLabel,
  className,
}: ChoiceGridProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const disabled = options.map((o) => !!o.disabled);
  const selectedIndex = options.findIndex((o) => o.value === value);
  // Roving tabindex: one stop in the tab order, the selected card (or the
  // first enabled one when nothing is selected yet).
  const tabStop = selectedIndex >= 0 ? selectedIndex : disabled.findIndex((d) => !d);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const current = refs.current.findIndex((el) => el === document.activeElement);
    const next = nextRadioIndex(e.key, current < 0 ? Math.max(selectedIndex, 0) : current, disabled);
    if (next === null) return;
    e.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel}
      onKeyDown={onKeyDown}
      className={cx("grid gap-3", COLS[columns], className)}
    >
      {options.map((o, i) => {
        const selected = o.value === value;
        const hue = o.hue ? HUE_CLASSES[o.hue] : null;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={o.disabled}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx(
              "kit-t kit-focus kit-press kit-lift relative flex min-h-[4.5rem] w-full items-start gap-3 rounded-xl border p-4 pr-11 text-left shadow-[var(--e1)]",
              "disabled:cursor-not-allowed disabled:opacity-45",
              selected
                ? "border-accent bg-accent/[0.08]"
                : "border-hairline bg-surface-1 hover:border-white/20",
            )}
          >
            {o.icon ? (
              <span
                className={cx(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                  hue ? hue.tile : "border-hairline bg-white/[0.04]",
                )}
              >
                <Icon name={o.icon} className={cx("h-5 w-5", hue ? hue.icon : "text-muted")} />
              </span>
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground">{o.title}</span>
              {o.description ? (
                <span className="mt-1 block text-[13px] leading-snug text-muted">
                  {o.description}
                </span>
              ) : null}
              {o.meta ? (
                <span className="mt-2 block text-xs tabular-nums text-muted">{o.meta}</span>
              ) : null}
            </span>
            <span
              aria-hidden
              className={cx(
                "kit-t absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white",
                selected ? "opacity-100" : "opacity-0",
              )}
            >
              <Icon name="check" className="h-3.5 w-3.5" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
