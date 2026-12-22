"use client";

// A friendly empty state: a small picture, one plain heading, one sentence and
// ONE action. Never an empty grey box.

import type { ReactNode } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import type { RoomId } from "@/lib/rooms";

import { RoomPreview } from "./previews";

export function EmptyRoom({
  icon,
  picture,
  title,
  body,
  action,
  className = "",
}: {
  icon?: IconName;
  /** Show the small animated picture of a room instead of an icon. */
  picture?: RoomId;
  title: string;
  body: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`lit flex flex-col items-center px-6 py-10 text-center sm:py-12 ${className}`}
      style={{ background: "color-mix(in oklab, var(--room) 4%, #15151b)" }}
    >
      {picture ? (
        <RoomPreview room={picture} className="h-24 w-40" />
      ) : icon ? (
        <span className="stage-tile flex h-14 w-14 items-center justify-center">
          <span className="room-ink h-6 w-6">
            <Icon name={icon} className="block h-full w-full" />
          </span>
        </span>
      ) : null}
      <h3 className="mt-5 font-display text-[28px] font-normal leading-tight text-foreground">{title}</h3>
      <p className="mt-2 max-w-[46ch] text-[15px] leading-relaxed text-muted">{body}</p>
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
