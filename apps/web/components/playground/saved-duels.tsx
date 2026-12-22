"use client";

// Saved duels: the experiments the API keeps. Open one to see both answers again.

import { parseApiDate, relativeTime } from "@/components/dash/format";
import { Button, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, LitButton } from "@/components/room";
import { modelName } from "@/lib/model-name";

export type SavedDuel = {
  id: string;
  title: string;
  created_at: string;
  models: string[];
};

/** Keeps only well-formed list rows. */
export function cleanSaved(data: unknown): SavedDuel[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x) => x && typeof x.id === "string")
    .map((x) => ({
      id: x.id,
      title: typeof x.title === "string" && x.title ? x.title : "Untitled duel",
      created_at: typeof x.created_at === "string" ? x.created_at : "",
      models: Array.isArray(x.models) ? x.models.filter((m: unknown): m is string => typeof m === "string") : [],
    }));
}

export function SavedDuels({
  duels,
  error,
  openingId,
  now,
  onOpen,
  onRetry,
  onStart,
}: {
  /** null = still loading, [] = loaded and empty. */
  duels: SavedDuel[] | null;
  error: string | null;
  openingId: string | null;
  now: Date;
  onOpen: (id: string) => void;
  onRetry: () => void;
  onStart: () => void;
}) {
  if (duels === null && !error) {
    return (
      <div aria-busy="true" className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {error}
        </p>
        <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      </div>
    );
  }
  if (!duels || duels.length === 0) {
    return (
      <EmptyRoom
        picture="playground"
        title="No saved duels yet"
        body="Run a duel and press Save this duel. It lands here, and you can open it again any time."
        action={
          <Button icon="play" onClick={onStart}>
            Start a duel
          </Button>
        }
      />
    );
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {duels.map((d) => {
        const when = parseApiDate(d.created_at);
        return (
          <li key={d.id}>
            <LitButton
              onClick={() => onOpen(d.id)}
              disabled={openingId !== null}
              className="flex min-h-[96px] w-full flex-col justify-between gap-3 rounded-xl p-4"
            >
              <span className="text-[15px] font-medium leading-snug text-foreground">{d.title}</span>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
                <span>
                  {d.models.length === 2 ? `${modelName(d.models[0])} against ${modelName(d.models[1])}` : "Two models"}
                </span>
                {when ? <span>{relativeTime(when, now)}</span> : null}
                <span className="ml-auto inline-flex items-center gap-1 text-foreground/80">
                  {openingId === d.id ? "Opening" : "Open"}
                  <Icon name={openingId === d.id ? "refresh" : "chevron-right"} className="h-4 w-4" />
                </span>
              </span>
            </LitButton>
          </li>
        );
      })}
    </ul>
  );
}
