"use client";

// The cards on the Workflows page: one for an example, one for a saved
// workflow. Both show a picture of the chain that lights up on hover.

import { Button } from "@/components/kit";
import { LitCard } from "@/components/room";

import { ChainPicture, chainHost } from "./chain-picture";
import type { ChainStep } from "./chain-logic";
import { agentDisplayName } from "./format";

export function WorkflowCard({
  title,
  line,
  meta,
  rounds,
  busy,
  anyBusy,
  canRun,
  onRun,
  onOpen,
  onDelete,
}: {
  title: string;
  line: string;
  /** A quiet third line, for example "Edited 2 hours ago". */
  meta?: string;
  /** Null while the picture is still loading. */
  rounds: ChainStep[][] | null;
  busy: "run" | "open" | null;
  anyBusy: boolean;
  /** An empty workflow never offers Run. */
  canRun: boolean;
  onRun: () => void;
  onOpen: () => void;
  onDelete?: () => void;
}) {
  return (
    <LitCard className={`${chainHost} flex h-full flex-col gap-4 rounded-xl bg-[#14141b] p-5`}>
      <div className="flex min-h-[150px] items-center">
        {rounds && rounds.length > 0 ? (
          <ChainPicture rounds={rounds} nameOf={agentDisplayName} />
        ) : (
          <div className="h-16 w-48 animate-pulse rounded-xl bg-white/[0.04]" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-[24px] leading-tight text-foreground">{title}</h3>
        <p className="mt-1.5 text-[14px] leading-snug text-muted">{line}</p>
        {meta ? <p className="mt-2 text-[12px] text-muted">{meta}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {canRun ? (
          <Button size="sm" icon="play" loading={busy === "run"} disabled={anyBusy} onClick={onRun}>
            Run
          </Button>
        ) : null}
        <Button size="sm" variant="secondary" loading={busy === "open"} disabled={anyBusy} onClick={onOpen}>
          Open
        </Button>
        {onDelete ? (
          <Button size="sm" variant="ghost" disabled={anyBusy} onClick={onDelete} aria-label={`Delete ${title}`}>
            Delete
          </Button>
        ) : null}
      </div>
    </LitCard>
  );
}
