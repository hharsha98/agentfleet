"use client";

// Sources as cards: domain, title and an external-link icon. No favicons are
// fetched from anyone (that would tell a third party what was read). Hovering
// or focusing a card lights up the step that found it.

import { useState } from "react";

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import type { Source } from "@/components/studio/tool-meta";

import { pageName } from "./page-name";
import type { LinkedHighlight } from "./use-linked-highlight";

const INITIAL = 6;

export function SourceCards({ sources, link }: { sources: Source[]; link: LinkedHighlight }) {
  const [all, setAll] = useState(false);
  if (sources.length === 0) return null;
  const shown = all ? sources : sources.slice(0, INITIAL);
  const hidden = sources.length - shown.length;

  return (
    <section aria-label="Sources">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-xs font-medium text-muted">
          Sources <span className="tabular-nums">({sources.length})</span>
        </p>
        {link.anyLinks ? (
          <p className="hidden text-xs text-muted [@media(hover:hover)]:block">Point at a source to see the step that found it.</p>
        ) : null}
      </div>
      <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
        {shown.map((s) => {
          const active = link.sourceActive(s.url);
          return (
            <li key={s.url} className="min-w-0">
              <a
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                onMouseEnter={() => link.hoverSource(s.url)}
                onMouseLeave={() => link.hoverSource(null)}
                onFocus={() => link.hoverSource(s.url)}
                onBlur={() => link.hoverSource(null)}
                className={cx(
                  "kit-t kit-focus kit-press flex min-h-14 items-start gap-2.5 rounded-xl border px-3 py-2.5",
                  active ? "border-accent bg-accent/10" : "border-hairline bg-surface-1 hover:border-white/20",
                )}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface-2 text-muted">
                  <Icon name={s.youtube ? "play" : "globe"} className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words text-sm leading-snug text-foreground">
                    {s.title || pageName(s.url)}
                  </span>
                  <span className="mt-0.5 block truncate font-mono text-[11px] text-muted">
                    {s.domain}
                  </span>
                  {s.snippet ? (
                    <span className="mt-1 line-clamp-2 break-words text-[13px] leading-snug text-muted">
                      {s.snippet}
                    </span>
                  ) : null}
                </span>
                <Icon name="external-link" className="mt-1 h-4 w-4 shrink-0 text-muted" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="kit-t kit-focus mt-2 min-h-10 rounded-lg px-2 text-sm text-[var(--accent-soft)] hover:text-foreground"
        >
          Show {hidden} more
        </button>
      ) : null}
    </section>
  );
}
