"use client";

// Cards that catch the pointer's light. The light itself is painted by CSS
// (.lit in globals.css) from --mx and --my, which <Room> keeps up to date.

import Link from "next/link";
import type { ComponentProps, HTMLAttributes } from "react";

import type { Hue } from "@/components/landing/icons";
import { HUE_CLASS } from "@/lib/rooms";

type LitProps = {
  /** Override the room's colour for this card (an agent's own hue, for example). */
  hue?: Hue | "accent";
  selected?: boolean;
};

function litClass(hue: LitProps["hue"], className: string | undefined): string {
  return ["lit", hue ? HUE_CLASS[hue] : "", className ?? ""].filter(Boolean).join(" ");
}

export function LitCard({ hue, selected, className, ...rest }: LitProps & HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} data-selected={selected ? "true" : undefined} className={litClass(hue, className)} />;
}

export function LitLink({ hue, selected, className, ...rest }: LitProps & ComponentProps<typeof Link>) {
  return <Link {...rest} data-selected={selected ? "true" : undefined} className={litClass(hue, className)} />;
}

export function LitButton({
  hue,
  selected,
  className,
  type = "button",
  ...rest
}: LitProps & Omit<ComponentProps<"button">, "ref">) {
  return (
    <button
      {...rest}
      type={type}
      aria-pressed={selected === undefined ? rest["aria-pressed"] : selected}
      data-selected={selected ? "true" : undefined}
      className={`${litClass(hue, className)} cursor-pointer text-left disabled:cursor-not-allowed disabled:opacity-45`}
    />
  );
}
