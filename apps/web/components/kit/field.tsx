"use client";

import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";

import { Icon } from "@/components/landing/icons";

import { cx, sliderFraction } from "./kit-logic";

type FieldCtx = {
  id: string;
  describedBy?: string;
  invalid: boolean;
  required: boolean;
};
const FieldContext = createContext<FieldCtx | null>(null);

/** Props every control inside a <Field> picks up automatically. */
function useFieldProps(own: { id?: string; "aria-describedby"?: string; required?: boolean }) {
  const ctx = useContext(FieldContext);
  const describedBy = [own["aria-describedby"], ctx?.describedBy].filter(Boolean).join(" ") || undefined;
  return {
    id: own.id ?? ctx?.id,
    "aria-describedby": describedBy,
    "aria-invalid": ctx?.invalid || undefined,
    required: own.required ?? ctx?.required,
  };
}

export type FieldProps = {
  label: string;
  hint?: string;
  /** Shown in red under the control. Makes the control aria-invalid. */
  error?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
};

export function Field({ label, hint, error, required = false, children, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: !!error, required }}>
      <div className={cx("flex flex-col gap-1.5", className)}>
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
          {required ? (
            <>
              <span aria-hidden className="ml-0.5 text-[var(--accent-soft)]">
                *
              </span>
              <span className="sr-only"> (required)</span>
            </>
          ) : null}
        </label>
        {hint ? (
          <p id={hintId} className="text-[13px] leading-snug text-muted">
            {hint}
          </p>
        ) : null}
        {children}
        {error ? (
          <p id={errorId} role="alert" className="flex items-start gap-1.5 text-[13px] leading-snug text-danger-soft">
            <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

const CONTROL =
  "kit-t kit-focus-inset w-full rounded-lg border bg-surface-0 px-3 text-base text-foreground placeholder:text-zinc-500 sm:text-sm hover:border-white/25 disabled:cursor-not-allowed disabled:opacity-45 aria-[invalid=true]:border-hue-red/70";
const CONTROL_BORDER = "border-hairline";

export type TextInputProps = Omit<ComponentProps<"input">, "ref">;

export function TextInput({ className, ...rest }: TextInputProps) {
  const f = useFieldProps(rest);
  return <input {...rest} {...f} className={cx(CONTROL, CONTROL_BORDER, "h-10", className)} />;
}

export type TextAreaProps = Omit<ComponentProps<"textarea">, "ref"> & {
  /** Grows with the text, up to `maxHeight` pixels, then scrolls. */
  autoGrow?: boolean;
  maxHeight?: number;
};

export function TextArea({ autoGrow = false, maxHeight = 240, className, rows = 3, ...rest }: TextAreaProps) {
  const f = useFieldProps(rest);
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = () => {
    const el = ref.current;
    if (!autoGrow || !el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  };
  useLayoutEffect(resize);
  return (
    <textarea
      {...rest}
      {...f}
      ref={ref}
      rows={rows}
      onInput={(e) => {
        resize();
        rest.onInput?.(e);
      }}
      className={cx(CONTROL, CONTROL_BORDER, "min-h-[5rem] py-2.5 leading-relaxed", autoGrow ? "resize-none" : "resize-y", className)}
    />
  );
}

export type SelectProps = Omit<ComponentProps<"select">, "ref">;

export function Select({ className, children, ...rest }: SelectProps) {
  const f = useFieldProps(rest);
  return (
    <div className="relative">
      <select
        {...rest}
        {...f}
        className={cx(CONTROL, CONTROL_BORDER, "h-10 cursor-pointer appearance-none pr-9", className)}
      >
        {children}
      </select>
      <Icon
        name="chevron-down"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
      />
    </div>
  );
}

export type SliderProps = Omit<ComponentProps<"input">, "ref" | "type" | "value" | "onChange" | "min" | "max"> & {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  /** Turns the number into text, e.g. (v) => `${v} agents`. */
  formatValue?: (value: number) => string;
};

export function Slider({ value, onChange, min = 0, max = 100, step = 1, formatValue, className, ...rest }: SliderProps) {
  const f = useFieldProps(rest);
  return (
    <div className={cx("flex items-center gap-3", className)}>
      <input
        {...rest}
        {...f}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ ["--kit-fill" as string]: `${sliderFraction(value, min, max) * 100}%` }}
        className="kit-range min-w-0 flex-1"
      />
      <output
        htmlFor={f.id}
        className="min-w-[3.5rem] rounded-md border border-hairline bg-surface-0 px-2 py-1 text-center text-sm tabular-nums text-foreground"
      >
        {formatValue ? formatValue(value) : value}
      </output>
    </div>
  );
}

export type ToggleProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible text next to the switch. It is also the accessible name. */
  label: ReactNode;
  disabled?: boolean;
  className?: string;
};

export function Toggle({ checked, onChange, label, disabled, className }: ToggleProps) {
  const id = useId();
  return (
    <div className={cx("flex min-h-10 items-center gap-3", className)}>
      <button
        id={`${id}-switch`}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          // The ::before makes the finger target taller than the drawing.
          "kit-t kit-focus kit-press relative h-6 w-11 shrink-0 rounded-full border before:absolute before:-inset-2.5 before:content-['']",
          "disabled:cursor-not-allowed disabled:opacity-45",
          checked ? "border-accent bg-accent" : "border-white/25 bg-white/10 hover:bg-white/15",
        )}
      >
        <span
          aria-hidden
          className="kit-t absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full bg-white shadow-[var(--e1)]"
          style={{ transform: checked ? "translateX(20px)" : "translateX(0)" }}
        />
      </button>
      <label
        id={id}
        htmlFor={`${id}-switch`}
        className={cx("flex min-h-10 items-center text-sm", disabled ? "text-muted" : "cursor-pointer text-foreground")}
      >
        {label}
      </label>
    </div>
  );
}
