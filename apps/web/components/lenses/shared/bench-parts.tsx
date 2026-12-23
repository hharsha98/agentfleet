"use client";

// Small building pieces every bench uses, so they all feel like one family:
// a titled section, the big "start" button and the "See the request" fold.

import type { ReactNode } from "react";

import { Button, CopyButton } from "@/components/kit";
import type { IconName } from "@/components/landing/icons";

export function BenchSection({
  title,
  hint,
  children,
  right,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  right?: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-medium leading-snug text-foreground">{title}</h3>
          {hint ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{hint}</p> : null}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/**
 * The one big button of a bench. It stays at the bottom of the screen while the
 * desk is longer than the screen, so it must be a direct child of the desk.
 */
export function RunBar({
  label,
  busy,
  disabled,
  icon = "sparkle",
  onClick,
  note,
}: {
  label: string;
  busy: boolean;
  disabled?: boolean;
  icon?: IconName;
  onClick: () => void;
  note?: string;
}) {
  return (
    // The fade lets the desk disappear softly behind the bar; clicks go through it.
    <div className="pointer-events-none sticky bottom-0 z-10 -mx-2 bg-gradient-to-t from-[#15151b] from-55% to-transparent pb-3 pt-8 !mt-1">
      <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-white/[0.12] bg-[#0f0f15] p-2 sm:gap-4 sm:p-2.5">
        <Button size="lg" icon={icon} onClick={onClick} disabled={busy || disabled} className="min-w-0 flex-1 sm:flex-none">
          {busy ? "Working on it" : label}
        </Button>
        {note ? <p className="max-w-[38%] text-[13px] leading-snug text-muted sm:max-w-none">{note}</p> : null}
      </div>
    </div>
  );
}

/** The exact words that will be sent, for people who want to see them. */
export function RequestFold({ text }: { text: string }) {
  return (
    <details className="group !mt-2 rounded-xl border border-hairline bg-[#101016]">
      <summary className="kit-focus-inset flex min-h-10 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3.5 text-[13px] text-muted hover:text-foreground">
        <span>See the request</span>
        <span aria-hidden className="text-xs transition-transform group-open:rotate-90">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 6 6 6-6 6" />
          </svg>
        </span>
      </summary>
      <div className="space-y-2 border-t border-hairline p-3.5">
        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-foreground/90">
          {text}
        </pre>
        <CopyButton text={text} label="Copy request" />
      </div>
    </details>
  );
}
