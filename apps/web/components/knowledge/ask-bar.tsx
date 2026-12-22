"use client";

// The question row under the map: one big field, one button, three examples.

import { forwardRef, type FormEvent } from "react";

import { Button, Chip } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import { displayName, shorten } from "./logic";

type AskBarProps = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  busy: boolean;
  /** No documents yet: the field is switched off and says why. */
  disabled: boolean;
  examples: string[];
  /** A question is on the page: phones then leave the examples out. */
  asked: boolean;
  scope: { id: string; filename: string } | null;
  onClearScope: () => void;
};

export const AskBar = forwardRef<HTMLInputElement, AskBarProps>(function AskBar(
  { value, onChange, onSubmit, busy, disabled, examples, asked, scope, onClearScope },
  ref,
) {
  function submit(e: FormEvent) {
    e.preventDefault();
    if (value.trim() && !disabled) onSubmit(value);
  }

  return (
    <div className="mt-6" data-tour="ask">
      <form onSubmit={submit} role="search" aria-label="Ask your documents" className="scroll-mt-20">
        <label htmlFor="ask-field" className="mb-2 block text-sm font-medium text-foreground">
          Ask your documents
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted">
              <Icon name="search" className="block h-full w-full" />
            </span>
            <input
              id="ask-field"
              ref={ref}
              type="text"
              value={value}
              maxLength={500}
              disabled={disabled}
              autoComplete="off"
              placeholder={disabled ? "First add something to read, then ask about it" : "Ask in your own words, for example “How do refunds work?”"}
              onChange={(e) => onChange(e.target.value)}
              className="kit-focus h-12 w-full rounded-xl border border-hairline bg-[#101016] pl-12 pr-4 text-base text-foreground placeholder:text-muted/80 disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
          <Button type="submit" size="lg" icon="search" loading={busy} disabled={disabled || !value.trim()} className="sm:min-w-32">
            Ask
          </Button>
        </div>
      </form>

      {scope ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          Looking only inside
          <span className="room-ink inline-flex max-w-full items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] py-1 pl-3 pr-1 text-[13px]">
            <span className="truncate">{shorten(displayName(scope.filename), 40)}</span>
            <button
              type="button"
              aria-label="Look in all documents again"
              onClick={onClearScope}
              className="kit-focus flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/10"
            >
              <Icon name="x" className="h-3.5 w-3.5" />
            </button>
          </span>
        </p>
      ) : null}

      {examples.length > 0 && !disabled ? (
        <div className={`mt-3 flex flex-wrap items-center gap-2 ${asked ? "max-sm:hidden" : ""}`} role="group" aria-label="Example questions">
          <span className="text-[13px] text-muted">Not sure what to ask? Try</span>
          {examples.map((q) => (
            <Chip key={q} disabled={busy} onClick={() => onSubmit(q)}>
              {q}
            </Chip>
          ))}
        </div>
      ) : null}
    </div>
  );
});
