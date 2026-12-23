"use client";

// The sources behind an answer. First at a glance: small tiles, the ones the
// answer really used in front. "Read the passages" opens the full board, every
// source with the text the agent saw, grouped by website.

import { useId, useMemo, useState } from "react";

import { Button, Chip } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { pageName } from "@/components/results/page-name";
import type { Source } from "@/components/studio/tool-meta";

import type { LensProps } from "../types";
import { arrange, bestFirst, markUsed, summary, type EvidenceSource } from "./evidence";

/** Tiles at a glance: two rows on a wide page, three tiles on a phone. */
const WIDE = 6;
const NARROW = 3;

function Used({ word = true }: { word?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-hue-green/15 px-1.5 py-0.5 text-[12px] text-hue-green">
      <Icon name="check" className="h-3 w-3" />
      <span className={word ? undefined : "sr-only"}>Used</span>
    </span>
  );
}

function Tile({ s, className }: { s: EvidenceSource; className?: string }) {
  return (
    <li className={cx("min-w-0", className)}>
      <a
        href={s.url}
        target="_blank"
        rel="noopener noreferrer"
        title={s.title || s.url}
        className="kit-t kit-focus kit-press flex h-full min-h-14 items-center gap-3 rounded-xl border border-hairline bg-[#14141b] px-3 py-2 hover:border-white/30"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-medium text-foreground">{s.title || pageName(s.url)}</span>
          <span className="block truncate text-[12.5px] text-muted">{s.domain}</span>
        </span>
        {s.used ? <Used word={false} /> : null}
      </a>
    </li>
  );
}

function Card({ s }: { s: EvidenceSource }) {
  return (
    <li className="min-w-0">
      <a
        href={s.url}
        target="_blank"
        rel="noopener noreferrer"
        className="kit-t kit-focus kit-press block h-full rounded-xl border border-hairline bg-[#14141b] p-3.5 hover:border-white/30"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="line-clamp-2 text-[14.5px] font-medium leading-snug text-foreground">{s.title || pageName(s.url)}</span>
          {s.used ? <Used /> : null}
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-muted">
          <Icon name="globe" className="h-3.5 w-3.5" />
          {s.domain}
        </span>
        {s.snippet ? <span className="mt-2 line-clamp-4 text-[13.5px] leading-relaxed text-foreground/85">{s.snippet}</span> : null}
      </a>
    </li>
  );
}

/** "Found 6 sources, used 4" with the tiles below. Every agent page uses it. */
export function FoundSources({ sources, answer }: { sources: readonly Source[]; answer: string }) {
  const [open, setOpen] = useState(false);
  const [usedOnly, setUsedOnly] = useState(false);
  const boardId = useId();
  const all = useMemo(() => markUsed(sources, answer), [sources, answer]);
  const first = useMemo(() => bestFirst(all).slice(0, WIDE), [all]);
  const view = useMemo(() => arrange(usedOnly ? all.filter((s) => s.used) : all), [all, usedOnly]);
  if (all.length === 0) return null;
  const anyUsed = all.some((s) => s.used);

  return (
    <section className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-display text-2xl text-foreground sm:text-3xl">{summary(all)}</h2>
        <Button
          variant="ghost"
          size="sm"
          className="-mr-2"
          icon={open ? "chevron-down" : "scroll-text"}
          aria-expanded={open}
          aria-controls={boardId}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "Close the passages" : "Read the passages"}
        </Button>
      </div>

      {open ? null : (
        <ul className="grid gap-2 @lg:grid-cols-2 @2xl:grid-cols-3">
          {first.map((s, i) => (
            <Tile key={s.url} s={s} className={i >= NARROW ? "hidden @lg:block" : undefined} />
          ))}
        </ul>
      )}

      <div id={boardId} hidden={!open} className="space-y-4">
        {anyUsed ? (
          <Chip selected={usedOnly} onClick={() => setUsedOnly((v) => !v)}>
            Used only
          </Chip>
        ) : null}
        {view.rest.length > 0 ? (
          <ul className="grid gap-2.5 @lg:grid-cols-2">
            {view.rest.map((s) => (
              <Card key={s.url} s={s} />
            ))}
          </ul>
        ) : null}
        {view.groups.map((g) => (
          <div key={g.domain}>
            <h3 className="mb-2 flex items-center gap-2 text-[13px] font-medium text-muted">
              <Icon name="globe" className="h-4 w-4" />
              {g.domain}
              <span className="tabular-nums">({g.sources.length})</span>
            </h3>
            <ul className="grid gap-2.5 @lg:grid-cols-2">
              {g.sources.map((s) => (
                <Card key={s.url} s={s} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

export function EvidenceLens({ run, data }: LensProps) {
  return <FoundSources sources={data.sources} answer={run.answer} />;
}
