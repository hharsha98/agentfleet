"use client";

// The three-dots menu for rare actions. A disclosure (a button and a plain list
// of links and buttons) so Tab still walks it; arrows, Home and End are a bonus.

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Icon, type IconName } from "@/components/landing/icons";

export type OverflowItem = {
  label: string;
  icon?: IconName;
  onSelect?: () => void;
  href?: string;
  tone?: "danger";
  hint?: string;
};

export function OverflowMenu({ label, items }: { label: string; items: OverflowItem[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);

  function close(restoreFocus: boolean) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  useEffect(() => {
    if (open) itemRefs.current[0]?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function move(delta: number) {
    const els = itemRefs.current.filter((el): el is HTMLElement => el !== null);
    if (els.length === 0) return;
    const at = els.findIndex((el) => el === document.activeElement);
    const next = at === -1 ? (delta > 0 ? 0 : els.length - 1) : (at + delta + els.length) % els.length;
    els[next]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape" && open) {
      e.stopPropagation();
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else move(e.key === "ArrowDown" ? 1 : -1);
    } else if (open && (e.key === "Home" || e.key === "End")) {
      e.preventDefault();
      const els = itemRefs.current.filter((el): el is HTMLElement => el !== null);
      (e.key === "Home" ? els[0] : els[els.length - 1])?.focus();
    }
  }

  return (
    <div
      ref={wrapRef}
      className="relative"
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        // No new target: Safari does not focus a clicked button. The outside press above closes it.
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`kit-t kit-focus kit-press flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border sm:h-9 sm:w-9 ${
          open
            ? "border-white/25 bg-white/[0.1] text-foreground"
            : "border-hairline bg-white/[0.03] text-muted hover:bg-white/[0.08] hover:text-foreground"
        }`}
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
          <circle cx="5.5" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="18.5" cy="12" r="1.6" />
        </svg>
      </button>
      {open ? (
        <div
          id={panelId}
          className="animate-menu-in absolute right-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-white/15 bg-[#14141a] p-1.5 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.8)]"
        >
          {items.map((item, i) => {
            const tone = item.tone === "danger" ? "text-danger-soft hover:bg-hue-red/15" : "text-foreground hover:bg-white/[0.07]";
            const body = (
              <>
                {item.icon ? <Icon name={item.icon} className="mt-0.5 h-4 w-4 shrink-0 opacity-80" /> : null}
                <span className="min-w-0">
                  <span className="block text-sm leading-tight">{item.label}</span>
                  {item.hint ? <span className="mt-0.5 block text-[13px] leading-snug text-muted">{item.hint}</span> : null}
                </span>
              </>
            );
            const cls = `kit-t flex min-h-10 w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left focus-visible:bg-white/[0.1] focus-visible:outline-none ${tone}`;
            return item.href ? (
              <Link
                key={item.label}
                href={item.href}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                onClick={() => setOpen(false)}
                className={cls}
              >
                {body}
              </Link>
            ) : (
              <button
                key={item.label}
                type="button"
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                onClick={() => {
                  close(true);
                  item.onSelect?.();
                }}
                className={cls}
              >
                {body}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
