"use client";

import { Icon } from "@/components/landing/icons";
import { Button, Skeleton } from "@/components/kit";
import { parseApiDate, relativeTime } from "@/components/dash/format";

import { modelLabel } from "./compare";

export type ExperimentSummary = {
  id: string;
  title: string;
  created_at: string;
  models: string[];
};

/** Keeps only well-formed list rows. */
export function cleanExperiments(data: unknown): ExperimentSummary[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((x) => x && typeof x.id === "string")
    .map((x) => ({
      id: x.id,
      title: typeof x.title === "string" && x.title ? x.title : "Untitled experiment",
      created_at: typeof x.created_at === "string" ? x.created_at : "",
      models: Array.isArray(x.models) ? x.models.filter((m: unknown): m is string => typeof m === "string") : [],
    }));
}

export function SavedExperiments({
  experiments,
  error,
  openingId,
  now,
  onOpen,
  onRetry,
}: {
  /** null = still loading, [] = loaded and empty. */
  experiments: ExperimentSummary[] | null;
  error: string | null;
  openingId: string | null;
  now: Date;
  onOpen: (id: string) => void;
  onRetry: () => void;
}) {
  if (experiments === null && !error) {
    return (
      <div aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }
  if (experiments === null) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
        <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }
  if (experiments.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-surface-1 text-muted">
          <Icon name="flask" className="h-5 w-5" />
        </span>
        <p className="text-sm font-semibold">No experiments saved yet</p>
        <p className="max-w-xs text-[13px] text-muted">Run both models, then save the comparison to keep it here.</p>
      </div>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {experiments.map((e) => {
        const when = parseApiDate(e.created_at);
        return (
          <li key={e.id} className="flex flex-col gap-3 rounded-xl border border-hairline bg-surface-1 p-4">
            <div className="min-w-0">
              <h3 className="line-clamp-2 break-words text-sm font-semibold">{e.title}</h3>
              <p className="mt-1 text-xs tabular-nums text-muted">{when ? relativeTime(when, now) : ""}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {e.models.map((m, i) => (
                <span key={i} className="rounded-full border border-hairline px-2 py-0.5 text-[11px] text-foreground">
                  {i === 0 ? "A" : "B"}: {modelLabel(m)}
                </span>
              ))}
            </div>
            <div>
              <Button size="sm" variant="secondary" icon="history" loading={openingId === e.id} onClick={() => onOpen(e.id)}>
                Reopen
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
