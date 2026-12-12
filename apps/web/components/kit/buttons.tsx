"use client";

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

import { Icon, type IconName } from "@/components/landing/icons";

import { cx } from "./kit-logic";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

// One radius for every kit control: rounded-lg. Hover colours only apply for
// a real mouse (Tailwind v4 gates `hover:` behind (hover: hover)).
const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-white border border-transparent shadow-[var(--e1)] hover:bg-[color-mix(in_srgb,var(--accent)_86%,white)]",
  secondary:
    "bg-surface-2 text-foreground border border-hairline hover:bg-surface-3 hover:border-white/20",
  ghost:
    "bg-transparent text-muted border border-transparent hover:bg-white/[0.06] hover:text-foreground",
  danger:
    "bg-hue-red/15 text-danger-soft border border-hue-red/35 hover:bg-hue-red/25 hover:text-foreground",
};

// Touch targets: every size is 40px tall on phones. Small shrinks to 32px
// only from the sm breakpoint up (mouse and keyboard users).
const SIZE: Record<ButtonSize, string> = {
  sm: "h-10 sm:h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-12 px-6 text-base gap-2.5",
};

const ICON_ONLY_SIZE: Record<ButtonSize, string> = {
  sm: "h-10 w-10 sm:h-8 sm:w-8",
  md: "h-10 w-10",
  lg: "h-12 w-12",
};

const ICON_SIZE: Record<ButtonSize, string> = {
  sm: "h-4 w-4",
  md: "h-[18px] w-[18px]",
  lg: "h-5 w-5",
};

const DISABLED =
  "disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45";

export function buttonClasses(
  variant: ButtonVariant,
  size: ButtonSize,
  iconOnly = false,
  extra?: string,
): string {
  return cx(
    "kit-t kit-focus kit-press relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-lg font-medium leading-none",
    VARIANT[variant],
    iconOnly ? ICON_ONLY_SIZE[size] : SIZE[size],
    DISABLED,
    extra,
  );
}

function Spinner({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      className={cx("kit-spin", className)}
      aria-hidden
    >
      <circle cx="12" cy="12" r="8.25" opacity="0.25" />
      <path d="M12 3.75a8.25 8.25 0 0 1 8.25 8.25" />
    </svg>
  );
}

type BaseProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
};

export type ButtonProps = Omit<ComponentProps<"button">, "ref"> &
  BaseProps & {
    /** Shows a small spinner, sets aria-busy, blocks clicks. Width stays the same. */
    loading?: boolean;
  };

function Content({
  size,
  icon,
  iconRight,
  children,
}: {
  size: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  children?: ReactNode;
}) {
  return (
    <>
      {icon ? <Icon name={icon} className={ICON_SIZE[size]} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} className={ICON_SIZE[size]} /> : null}
    </>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  iconRight,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      className={buttonClasses(variant, size, false, className)}
    >
      {/* The label stays in the layout (just invisible) while loading, so the
          button never changes width. */}
      <span
        className={cx("inline-flex items-center justify-center", size === "lg" ? "gap-2.5" : size === "md" ? "gap-2" : "gap-1.5", loading && "invisible")}
      >
        <Content size={size} icon={icon} iconRight={iconRight}>
          {children}
        </Content>
      </span>
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner className={ICON_SIZE[size]} />
        </span>
      ) : null}
    </button>
  );
}

export type IconButtonProps = Omit<ComponentProps<"button">, "ref" | "aria-label"> & {
  "aria-label": string;
  icon: IconName;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
};

export function IconButton({
  icon,
  variant = "ghost",
  size = "md",
  loading = false,
  disabled,
  className,
  type = "button",
  onClick,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      className={buttonClasses(variant, size, true, className)}
    >
      {loading ? (
        <Spinner className={ICON_SIZE[size]} />
      ) : (
        <Icon name={icon} className={ICON_SIZE[size]} />
      )}
    </button>
  );
}

export type LinkButtonProps = Omit<ComponentProps<typeof Link>, "ref"> & BaseProps;

export function LinkButton({
  variant = "secondary",
  size = "md",
  icon,
  iconRight,
  className,
  children,
  ...rest
}: LinkButtonProps) {
  return (
    <Link {...rest} className={buttonClasses(variant, size, false, className)}>
      <Content size={size} icon={icon} iconRight={iconRight}>
        {children}
      </Content>
    </Link>
  );
}
