"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { Icon, type IconName } from "@/components/landing/icons";

import { Button, IconButton, LinkButton } from "./buttons";
import { cx } from "./kit-logic";

export type ToastInput = {
  title: string;
  description?: string;
  tone?: "success" | "error" | "info";
  action?: { label: string; href?: string; onClick?: () => void };
};

type ToastItem = ToastInput & { id: number; tone: NonNullable<ToastInput["tone"]> };

type ToastApi = {
  toast: (input: ToastInput) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast() needs <ToastProvider> above it (the app layout has one).");
  return ctx;
}

const AUTO_DISMISS_MS = 5000;
const MAX_VISIBLE = 4;

const TONE: Record<ToastItem["tone"], { icon: IconName; tile: string }> = {
  success: { icon: "check", tile: "border-hue-green/30 bg-hue-green/12 text-ok-soft" },
  error: { icon: "alert-triangle", tile: "border-hue-red/35 bg-hue-red/15 text-danger-soft" },
  info: { icon: "info", tile: "border-white/15 bg-white/[0.06] text-zinc-300" },
};

// IMPORTANT: this provider renders NO wrapper element. It is a context
// provider plus a SIBLING fixed region, so wrapping the app layout in it does
// not add an ancestor <div> around any page (the e2e card locators depend on
// that, see app/(app)/layout.tsx).
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = nextId.current++;
    setItems((list) => [...list, { ...input, id, tone: input.tone ?? "info" }].slice(-MAX_VISIBLE));
    return id;
  }, []);

  const api = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
      >
        {items.map((t) => (
          <ToastCard key={t.id} item={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(AUTO_DISMISS_MS);
  const startedAt = useRef(0);

  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const id = window.setTimeout(() => onDismiss(item.id), remaining.current);
    return () => {
      window.clearTimeout(id);
      // Remember how much time was left so a hover only pauses the clock.
      remaining.current = Math.max(1000, remaining.current - (Date.now() - startedAt.current));
    };
  }, [paused, item.id, onDismiss]);

  const tone = TONE[item.tone];
  const act = item.action;

  return (
    <div
      role="group"
      aria-label={item.title}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false);
      }}
      className="kit-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-hairline bg-surface-2 p-3 pr-2 shadow-[var(--e3)]"
    >
      <span className={cx("mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border", tone.tile)}>
        <Icon name={tone.icon} className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-sm font-medium text-foreground">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{item.description}</p> : null}
        {act ? (
          <div className="mt-2">
            {act.href ? (
              <LinkButton href={act.href} variant="secondary" size="sm" onClick={() => onDismiss(item.id)}>
                {act.label}
              </LinkButton>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  act.onClick?.();
                  onDismiss(item.id);
                }}
              >
                {act.label}
              </Button>
            )}
          </div>
        ) : null}
      </div>
      <IconButton icon="x" size="sm" aria-label="Close notification" onClick={() => onDismiss(item.id)} />
    </div>
  );
}
