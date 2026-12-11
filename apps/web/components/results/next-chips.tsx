"use client";

// "Try this next" chips and "Hand this to another agent" links. Shared by the
// Chat reply and the Studio finish panel.

import Link from "next/link";

import { AgentGlyph } from "@/components/agent-visual";
import type { Handoff } from "@/lib/studio-presets";

const chip =
  "kit-t kit-focus kit-press inline-flex min-h-10 items-center rounded-full border border-hairline bg-surface-1 px-3.5 py-1.5 text-left text-sm text-muted hover:border-white/20 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45";

export function NextChips({
  followUps,
  handoffs,
  onFollowUp,
  handoffHref,
  nameOf,
  disabled = false,
}: {
  followUps: string[];
  handoffs: Handoff[];
  onFollowUp?: (text: string) => void;
  handoffHref: (h: Handoff) => string;
  nameOf: (slug: string) => string;
  disabled?: boolean;
}) {
  if (followUps.length === 0 && handoffs.length === 0) return null;
  return (
    <div className="space-y-3">
      {followUps.length > 0 && onFollowUp ? (
        <div>
          <p className="text-xs font-medium text-muted">Try this next</p>
          <ul className="m-0 mt-2 flex list-none flex-wrap gap-2 p-0">
            {followUps.map((f) => (
              <li key={f}>
                <button type="button" disabled={disabled} onClick={() => onFollowUp(f)} className={chip}>
                  {f}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {handoffs.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-muted">Hand this to another agent</p>
          <ul className="m-0 mt-2 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
            {handoffs.map((h) => (
              <li key={h.slug + h.label} className="min-w-0">
                <Link
                  href={handoffHref(h)}
                  className="kit-t kit-focus kit-press flex min-h-14 items-center gap-3 rounded-lg border border-hairline bg-surface-1 p-3 hover:border-white/20"
                >
                  <AgentGlyph slug={h.slug} name={nameOf(h.slug)} size="sm" />
                  <span className="min-w-0">
                    <span className="block text-sm text-foreground">{h.label}</span>
                    <span className="block text-[11px] text-muted">Opens {nameOf(h.slug)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
