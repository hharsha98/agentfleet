"use client";

import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { IconButton } from "./buttons";
import { cx, trapTarget } from "./kit-logic";
import { paletteOpen } from "./palette-open";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// True on the client, false while rendering on the server, so the portal
// (which needs document.body) never runs during server rendering.
const noopSubscribe = () => () => {};
function useIsClient() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

export type DrawerProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Sticky bottom area, e.g. the main action buttons. */
  footer?: ReactNode;
  className?: string;
};

// A modal side sheet: right side on wider screens, bottom sheet under 640px.
// Focus is trapped inside while open, Escape closes, focus goes back to the
// element that opened it, and the page behind does not scroll.
export function Drawer({ open, onClose, title, description, children, footer, className }: DrawerProps) {
  const isClient = useIsClient();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusables = () =>
      panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null) : [];
    // Start on the first control inside the body (skip the close button when
    // there is something else), otherwise on the panel itself.
    const list = focusables();
    (list[1] ?? list[0] ?? panel)?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (paletteOpen()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        panel?.focus();
        return;
      }
      const active = items.indexOf(document.activeElement as HTMLElement);
      const target = trapTarget(items.length, active, e.shiftKey);
      if (target !== null) {
        e.preventDefault();
        items[target].focus();
      } else if (active === -1) {
        e.preventDefault();
        items[0].focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = previousOverflow;
      opener?.focus?.();
    };
  }, [open]);

  if (!open || !isClient) return null;

  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div aria-hidden className="kit-fade-in absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cx(
          "kit-sheet absolute bottom-0 inset-x-0 flex max-h-[88dvh] flex-col rounded-t-xl border border-hairline bg-surface-2 shadow-[var(--e3)] outline-none",
          "sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[26rem] sm:rounded-none sm:rounded-l-xl",
          className,
        )}
      >
        <header className="flex items-start justify-between gap-3 border-b border-hairline px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-foreground">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-1 text-[13px] leading-snug text-muted">
                {description}
              </p>
            ) : null}
          </div>
          <IconButton icon="x" aria-label="Close" onClick={onClose} className="-mr-2 -mt-1" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <footer className="flex flex-wrap justify-end gap-2 border-t border-hairline px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
