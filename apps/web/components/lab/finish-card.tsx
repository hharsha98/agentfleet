"use client";

import Link from "next/link";

import { formatDelta, formatScore, scoreDelta } from "./lab-logic";
import { BTN_PRIMARY, BTN_SECONDARY } from "./lab-ui";
import type { CycleBody } from "./types";

/**
 * The resolved ending of a cycle. A recommended candidate gets the hero line
 * ("+18.5 points on 4 emails the coach never saw"); no gain, overfitting and
 * failures are explained plainly, because "nothing should ship" is a good
 * outcome too. Two "Try this next" nudges close the page.
 */
export function FinishCard({
  cycle,
  heldoutCount,
  replaying,
  busy,
  onPromote,
  onRunAgain,
}: {
  cycle: CycleBody;
  heldoutCount: number;
  replaying: boolean;
  busy: boolean;
  onPromote: () => void;
  onRunAgain: () => void;
}) {
  const failed = cycle.status === "failed" || cycle.verdict === "failed";
  const verdict = cycle.verdict;
  const heldDelta = scoreDelta(cycle.scores.candidate_heldout, cycle.scores.champion_heldout);
  const trainDelta = scoreDelta(cycle.scores.candidate_train, cycle.scores.champion_train);
  const emails = `${heldoutCount} email${heldoutCount === 1 ? "" : "s"}`;

  let tone = "border-hairline";
  let headline = "";
  let body = "";

  if (failed) {
    tone = "border-hue-red/30";
    headline = "This cycle did not finish.";
    body = `${cycle.error ? `${cycle.error} ` : ""}Nothing was changed: the champion playbook is exactly as it was. You can run another cycle.`;
  } else if (verdict === "recommended" && heldDelta != null) {
    tone = "border-hue-green/40 af-glow-green";
    headline = `The new playbook scored ${formatDelta(heldDelta)} points on ${emails} the coach never saw.`;
    body = `Held-out score ${formatScore(cycle.scores.champion_heldout)} → ${formatScore(cycle.scores.candidate_heldout)}. Because the coach never saw these emails, this is a real improvement, not memorising. It is your call whether it ships.`;
  } else if (verdict === "overfit_warning") {
    tone = "border-hue-amber/40";
    headline = "Better on the practice emails, not on fresh ones. Nothing should ship.";
    body = `${trainDelta != null ? `Training score changed by ${formatDelta(trainDelta)}, but ` : ""}the held-out emails did not improve enough. That usually means the playbook memorised the practice emails. Catching this is exactly what the held-out test is for, and it is a good result.`;
  } else {
    headline = "No real gain this time. Nothing should ship.";
    body =
      cycle.verdict_reason ??
      "The new playbook did not beat the champion by enough on emails the coach never saw. Keeping the champion is the right call, and the lab did its job.";
  }

  return (
    <section
      aria-label="Cycle result"
      className={`af-card rounded-xl border bg-surface-1 p-5 sm:p-6 ${tone}`}
    >
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted">
        {failed ? "Cycle stopped" : "Cycle finished"}
      </p>
      <h2 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">{headline}</h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{body}</p>
      {!failed && cycle.verdict_reason && verdict === "recommended" ? (
        <p className="mt-2 max-w-3xl text-xs text-muted">{cycle.verdict_reason}</p>
      ) : null}

      {verdict === "recommended" && !failed ? (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={onPromote}
            disabled={replaying || busy}
            className={BTN_PRIMARY}
          >
            Promote to champion
          </button>
          {replaying ? (
            <span className="text-xs text-muted">
              Off during a replay: a recording cannot change the lab.
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-5 border-t border-hairline pt-4">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
          Try this next
        </h3>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={onRunAgain} className={BTN_SECONDARY}>
            Run another cycle
          </button>
          <Link href="/missions" className={BTN_SECONDARY}>
            Open Missions →
          </Link>
        </div>
      </div>
    </section>
  );
}
