"use client";

// The side panel that slides in over the canvas when a step is selected.
// Escape closes it and puts the focus back on the step.

import type { KeyboardEvent, ReactNode } from "react";

import { IconButton } from "@/components/kit";

import styles from "./builder.module.css";

export function Inspector({
  number,
  name,
  onClose,
  children,
}: {
  number: number;
  name: string;
  onClose: () => void;
  children: ReactNode;
}) {
  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  }
  return (
    <aside
      aria-label={`Step ${number}, ${name}`}
      data-tour="wf-inspector"
      onKeyDown={onKeyDown}
      className={`${styles.float} ${styles.inspector}`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-hairline px-5 py-3.5">
        <h2 className="min-w-0 truncate text-base font-medium text-foreground">
          <span className="font-display text-[22px] tabular-nums text-muted">{number}</span>
          <span className="ml-2.5">{name}</span>
        </h2>
        <IconButton aria-label="Close this panel" icon="x" size="sm" onClick={onClose} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
    </aside>
  );
}
