"use client";

// The one bar above the canvas: way back, the workflow's name, whether it is
// saved, undo and redo, tidy up, check, save and the one main button, Run.
// It sticks under the page header while you scroll.

import Link from "next/link";
import type { MouseEvent } from "react";

import { Button, IconButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { OverflowMenu, type OverflowItem } from "@/components/room";

export type SaveStatusKind = "saving" | "error" | "new" | "dirty" | "saved";

export function saveStatusKind(s: { saving: boolean; error: boolean; isNew: boolean; dirty: boolean }): SaveStatusKind {
  if (s.saving) return "saving";
  if (s.error) return "error";
  if (s.isNew) return "new";
  return s.dirty ? "dirty" : "saved";
}

const STATUS: Record<SaveStatusKind, { text: string; dot: string }> = {
  saving: { text: "Saving…", dot: "bg-white/50" },
  error: { text: "Not saved", dot: "bg-hue-red" },
  new: { text: "Not saved yet", dot: "bg-hue-amber" },
  dirty: { text: "Unsaved changes", dot: "bg-hue-amber" },
  saved: { text: "Saved", dot: "bg-hue-green" },
};

export function SaveStatus({ kind }: { kind: SaveStatusKind }) {
  const s = STATUS[kind];
  return (
    <span aria-live="polite" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px] text-muted">
      <span aria-hidden className={`h-2 w-2 rounded-full ${s.dot}`} />
      {s.text}
    </span>
  );
}

export function BuilderToolbar({
  name,
  onName,
  status,
  onBack,
  undo,
  redo,
  tidy,
  check,
  save,
  run,
  more,
  showHistory = true,
}: {
  name: string;
  onName: (v: string) => void;
  status: SaveStatusKind;
  onBack: (e: MouseEvent<HTMLAnchorElement>) => void;
  undo: { enabled: boolean; onClick: () => void };
  redo: { enabled: boolean; onClick: () => void };
  tidy: { enabled: boolean; onClick: () => void };
  check: { busy: boolean; onClick: () => void };
  save: { enabled: boolean; busy: boolean; onClick: () => void };
  run: { busy: boolean; onClick: () => void };
  more: OverflowItem[];
  /** Undo, redo and tidy up are about the canvas, so the phone editor leaves them out. */
  showHistory?: boolean;
}) {
  return (
    <div className="sticky top-[60px] z-30 rounded-2xl border border-hairline border-t-white/[0.16] bg-[#101016]/90 px-3 py-2.5 shadow-[0_18px_40px_-24px_rgb(0_0_0/0.9)] backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Link
          href="/workflows"
          onClick={onBack}
          className="kit-t kit-focus flex min-h-10 shrink-0 items-center gap-1 rounded-lg pr-2 text-sm text-muted hover:text-foreground"
        >
          <Icon name="chevron-right" className="h-4 w-4 rotate-180" />
          All workflows
        </Link>
        <span aria-hidden className="hidden h-6 w-px bg-hairline sm:block" />

        <div className="group/name relative min-w-0 flex-1 basis-48">
          <input
            value={name}
            onChange={(e) => onName(e.target.value)}
            placeholder="Workflow name"
            aria-label="Workflow name"
            maxLength={120}
            className="kit-t kit-focus-inset h-11 w-full min-w-0 truncate rounded-lg border border-transparent bg-transparent px-2.5 font-display text-[24px] leading-none text-foreground outline-none placeholder:text-zinc-500 hover:bg-white/[0.05] focus:border-hairline focus:bg-white/[0.05]"
          />
        </div>
        <SaveStatus kind={status} />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {showHistory ? (
            <>
              <IconButton
                icon="undo"
                aria-label="Undo"
                title="Undo (Ctrl or Cmd + Z)"
                size="sm"
                variant="secondary"
                disabled={!undo.enabled}
                onClick={undo.onClick}
              />
              <IconButton
                icon="redo"
                aria-label="Redo"
                title="Redo (Shift + Ctrl or Cmd + Z)"
                size="sm"
                variant="secondary"
                disabled={!redo.enabled}
                onClick={redo.onClick}
              />
              <Button
                size="sm"
                variant="ghost"
                icon="wand"
                aria-label="Tidy up"
                title="Line the steps up in columns, in the order they run"
                disabled={!tidy.enabled}
                onClick={tidy.onClick}
              >
                <span className="hidden xl:inline">Tidy up</span>
              </Button>
            </>
          ) : null}
          <Button size="sm" variant="secondary" icon="check" loading={check.busy} onClick={check.onClick} data-tour="wf-check">
            Check
          </Button>
          <Button size="sm" variant="secondary" loading={save.busy} disabled={!save.enabled} onClick={save.onClick}>
            Save
          </Button>
          <Button size="sm" icon="play" loading={run.busy} onClick={run.onClick} data-tour="wf-run">
            Run
          </Button>
          <OverflowMenu label="More" items={more} />
        </div>
      </div>
    </div>
  );
}
