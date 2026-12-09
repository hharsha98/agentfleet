"use client";

import { Panel } from "@/components/dash/panel";

import { formatScore, type ChartPoint } from "./lab-logic";
import { STATUS_LABEL, STATUS_PILL } from "./lab-ui";

/**
 * Generation timeline: horizontal on wide screens, vertical on phones. Each
 * node shows its held-out score and status; clicking one selects it for the
 * playbook diff and evidence below.
 */
export function GenerationTimeline({
  points,
  selectedKey,
  onSelect,
}: {
  points: ChartPoint[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <Panel
      title="Generations"
      description="Every version of the team's playbook is kept. G0 is the starting point; the champion is the one in use."
      hue="green"
    >
      {points.length === 0 ? (
        <p className="text-sm text-muted">No generations yet.</p>
      ) : (
        <ol className="flex flex-col gap-0 md:flex-row md:items-stretch md:overflow-x-auto md:pb-1">
          {points.map((p, i) => {
            const selected = selectedKey === p.key;
            const champion = p.status === "champion";
            return (
              <li key={p.key} className="flex flex-col md:flex-row md:items-center">
                <button
                  type="button"
                  disabled={p.pending}
                  onClick={() => onSelect(p.key)}
                  aria-pressed={selected}
                  className={`flex min-h-14 w-full cursor-pointer flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default md:w-44 ${
                    champion ? "af-glow-green" : ""
                  } ${
                    selected
                      ? "border-accent/60 bg-accent/10"
                      : "border-hairline bg-surface-2 hover:bg-surface-3"
                  } ${p.pending ? "animate-pulse-soft" : ""}`}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">{p.label}</span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
                        STATUS_PILL[p.status] ?? STATUS_PILL.retired
                      }`}
                    >
                      {p.pending ? "Building" : (STATUS_LABEL[p.status] ?? p.status)}
                    </span>
                  </span>
                  <span className="text-xs text-muted">
                    Held-out{" "}
                    <span
                      className={`font-mono ${p.heldout == null ? "text-muted" : "text-foreground"}`}
                    >
                      {formatScore(p.heldout)}
                    </span>
                  </span>
                  {champion ? (
                    <span className="text-[11px] font-medium text-hue-green">★ In use now</span>
                  ) : p.status === "retired" ? (
                    <span className="text-[11px] text-muted">Replaced or rolled back</span>
                  ) : null}
                </button>
                {i < points.length - 1 ? (
                  <span
                    aria-hidden
                    className="mx-auto h-4 w-px bg-hairline md:mx-0 md:h-px md:w-5"
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}
