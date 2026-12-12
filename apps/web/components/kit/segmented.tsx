"use client";

import { useRef, type KeyboardEvent } from "react";

import { cx, nextRadioIndex } from "./kit-logic";

export type SegmentedOption = { value: string; label: string; disabled?: boolean };

export type SegmentedProps = {
  /** 2 to 5 options. */
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
  labelledBy?: string;
  ariaLabel?: string;
  className?: string;
  /** Options keep their own width and flow onto a second line when the row is
   *  too narrow (five labels on a phone). No sliding indicator in this mode:
   *  the selected option is filled instead. Keys work the same. */
  wrap?: boolean;
};

// The indicator is one absolutely positioned block as wide as one segment. It
// slides with transform only (translateX in whole-segment steps). Segments are
// equal width (grid of 1fr columns), which makes that exact.
export function Segmented({
  options,
  value,
  onChange,
  labelledBy,
  ariaLabel,
  className,
  wrap = false,
}: SegmentedProps) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const items = options.slice(0, 5);
  const count = Math.max(items.length, 1);
  const disabled = items.map((o) => !!o.disabled);
  const index = Math.max(
    0,
    items.findIndex((o) => o.value === value),
  );

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const next = nextRadioIndex(e.key, index, disabled);
    if (next === null) return;
    e.preventDefault();
    onChange(items[next].value);
    refs.current[next]?.focus();
  }

  if (wrap) {
    return (
      <div
        role="radiogroup"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        onKeyDown={onKeyDown}
        className={cx(
          "inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-hairline bg-surface-0 p-1",
          className,
        )}
      >
        {items.map((o, i) => {
          const selected = i === index;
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
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(o.value)}
              className={cx(
                "kit-t kit-focus kit-press h-10 rounded-md border px-3 text-sm font-medium sm:h-9",
                "disabled:cursor-not-allowed disabled:opacity-45",
                selected
                  ? "border-white/10 bg-surface-3 text-foreground shadow-[var(--e1)]"
                  : "border-transparent text-muted hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel}
      onKeyDown={onKeyDown}
      style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      className={cx(
        "relative grid w-full rounded-lg border border-hairline bg-surface-0 p-1 sm:inline-grid sm:w-auto sm:min-w-[16rem]",
        className,
      )}
    >
      <span
        aria-hidden
        className="kit-indicator pointer-events-none absolute bottom-1 left-1 top-1 rounded-md border border-white/10 bg-surface-3 shadow-[var(--e1)]"
        style={{
          width: `calc((100% - 0.5rem) / ${count})`,
          transform: `translateX(${index * 100}%)`,
          transition: "transform var(--dur-base) var(--ease-out)",
        }}
      />
      {items.map((o, i) => {
        const selected = i === index;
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
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx(
              // Phones: three equal columns are ~105 px each, so labels get less
              // side padding and a two-word label may wrap instead of being cut.
              "kit-t kit-focus kit-press relative z-10 h-10 min-w-0 truncate rounded-md px-1.5 text-sm font-medium max-sm:whitespace-normal max-sm:leading-tight sm:h-9 sm:px-3",
              "disabled:cursor-not-allowed disabled:opacity-45",
              selected ? "text-foreground" : "text-muted hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
