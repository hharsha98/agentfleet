"use client";

// A small picture of a chain: one tile per step, steps that run together
// stacked, a line between rounds. On hover or keyboard focus of the card
// around it (the "host" class), light runs left to right.

import { Fragment, type CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";

import type { ChainStep } from "./chain-logic";
import styles from "./chains.module.css";

const MAX_ROUNDS = 5;

export const chainHost = styles.host;

export function ChainPicture({
  rounds,
  nameOf,
}: {
  rounds: ChainStep[][];
  nameOf: (slug: string) => string;
}) {
  const shown = rounds.slice(0, MAX_ROUNDS);
  const hidden = rounds.slice(MAX_ROUNDS).reduce((n, r) => n + r.length, 0);
  const label = rounds.map((r) => r.map((s) => nameOf(s.slug)).join(" and ")).join(", then ");

  return (
    <div className={styles.picture} role="img" aria-label={`Steps: ${label}`}>
      {shown.map((round, i) => (
        <Fragment key={round[0].id}>
          {i > 0 ? <span className={styles.link} style={{ "--i": i } as CSSProperties} /> : null}
          <span className={styles.round}>
            {round.map((s) => {
              const visual = AGENT_VISUALS[s.slug];
              const hue = visual?.hue ?? hueForSlug(s.slug);
              return (
                <span
                  key={s.id}
                  className={`stage-tile ${styles.tile}`}
                  style={{ "--node": `var(--hue-${hue})`, "--i": i } as CSSProperties}
                >
                  <span style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
                    <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
                  </span>
                </span>
              );
            })}
          </span>
        </Fragment>
      ))}
      {hidden > 0 ? <span className={styles.more}>+{hidden} more</span> : null}
    </div>
  );
}
