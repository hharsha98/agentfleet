"use client";

// A small "are you sure?" window with up to three choices. Escape means
// "stay", focus is kept inside, and it goes back to where it was afterwards.

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button, type ButtonVariant } from "@/components/kit";
import { trapTarget } from "@/components/kit/kit-logic";

export type ConfirmChoice = { label: string; onClick: () => void; variant?: ButtonVariant; busy?: boolean };

export function ConfirmDialog({
  open,
  title,
  children,
  choices,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  /** The safest choice last: it is the one that keeps things as they are. */
  choices: ConfirmChoice[];
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const cancelRef = useRef(onCancel);
  useEffect(() => {
    cancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    panel?.querySelector<HTMLElement>("button")?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        cancelRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>("button:not([disabled])"));
      const target = trapTarget(items.length, items.indexOf(document.activeElement as HTMLElement), e.shiftKey);
      if (target !== null) {
        e.preventDefault();
        items[target]?.focus();
      }
    }
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 p-4 backdrop-blur-[2px] sm:items-center">
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="kit-pop-in w-full max-w-md rounded-2xl border border-white/15 bg-[#14141a] p-6 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]"
      >
        <h2 id={titleId} className="font-display text-[26px] leading-tight text-foreground">
          {title}
        </h2>
        <div className="mt-2 text-[15px] leading-relaxed text-muted">{children}</div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {choices.map((c) => (
            <Button key={c.label} variant={c.variant ?? "secondary"} loading={c.busy} onClick={c.onClick}>
              {c.label}
            </Button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
