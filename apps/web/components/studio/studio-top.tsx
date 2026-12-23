"use client";

// The top line of an agent's room: where you came from, who this is, and the
// few things you do to the room itself (past runs, more, a tour).

import Link from "next/link";

import { AgentGlyph } from "@/components/agent-visual";
import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { OverflowMenu, TourButton, type OverflowItem, type TourStep } from "@/components/room";

export function StudioTop({
  agent,
  soft,
  pastCount,
  onPast,
  more,
  tour,
}: {
  agent: { slug: string; name: string };
  soft: string;
  /** null while the list is still loading or the server has none. */
  pastCount: number | null;
  onPast: () => void;
  more: OverflowItem[];
  tour: TourStep[];
}) {
  return (
    <header className="room-rise">
      <Link
        href="/agents"
        className="kit-t kit-focus -ml-2 inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:text-foreground"
      >
        <Icon name="arrow-right" className="h-4 w-4 rotate-180" />
        All agents
      </Link>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-4">
          <AgentGlyph
            slug={agent.slug}
            name={agent.name}
            size="md"
            className="!h-14 !w-14 shrink-0 !rounded-2xl [&_svg]:!h-7 [&_svg]:!w-7"
          />
          <div className="min-w-0">
            <h1 className="font-display text-[34px] font-normal leading-[1.05] tracking-[-0.015em] text-foreground sm:text-[44px]">
              {agent.name}
            </h1>
            <p className="room-ink mt-1 text-[17px] leading-snug sm:text-[19px]">{soft}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            icon="history"
            onClick={onPast}
            data-tour="past"
            aria-haspopup="dialog"
          >
            Past runs{pastCount !== null && pastCount > 0 ? ` (${pastCount})` : ""}
          </Button>
          <span data-tour="more">
            <OverflowMenu label={`More about ${agent.name}`} items={more} />
          </span>
          <TourButton id="studio" steps={tour} />
        </div>
      </div>
    </header>
  );
}
