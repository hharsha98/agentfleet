"use client";

// One product on the shelf: a tall card with the agent's glowing tile and its
// tools. On hover the "box" opens a little: the tile lifts and the lid line
// slides up. Click anywhere on the card to open the preview.

import { Icon } from "@/components/landing/icons";
import { Button, LinkButton, StatusPill } from "@/components/kit";
import { LitCard } from "@/components/room";
import { toolWords } from "@/lib/studio-presets";

import { categoryLabel, examplesFor, lookFor, type Template } from "./meta";

export type InstallStatus = {
  phase: "idle" | "busy" | "added" | "error";
  /** Why it is added: freshly installed, or it was already there. */
  how?: "new" | "already";
  agentSlug?: string;
  message?: string;
};

/** The buttons after (or instead of) installing. Shared by the card and the preview drawer. */
export function InstallControls({
  template,
  status,
  onInstall,
  size = "md",
}: {
  template: Template;
  status: InstallStatus;
  onInstall: (slug: string) => void;
  size?: "sm" | "md";
}) {
  if (status.phase === "added") {
    const slug = status.agentSlug ?? template.slug;
    return (
      <div className="space-y-3">
        <StatusPill status="done" label={status.how === "already" ? "Already in your fleet" : "It is in your fleet"} />
        <div className="flex flex-wrap gap-2">
          <LinkButton size={size} className="max-sm:flex-1" iconRight="arrow-right" href={`/agents/${encodeURIComponent(slug)}`}>
            Open it
          </LinkButton>
          <LinkButton size={size} className="max-sm:flex-1" variant="secondary" icon="pencil" href={`/agents?new=1&from=${encodeURIComponent(slug)}`}>
            Change it
          </LinkButton>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Button size={size} icon="plus" loading={status.phase === "busy"} onClick={() => onInstall(template.slug)}>
        {status.phase === "error" ? "Try again" : "Add to my fleet"}
      </Button>
      {status.phase === "error" ? (
        <p role="alert" className="flex items-start gap-2 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {status.message}
        </p>
      ) : null}
    </div>
  );
}

export function TemplateCard({
  template,
  status,
  onOpen,
  onInstall,
  onTry,
  allAdded = false,
}: {
  template: Template;
  status: InstallStatus;
  onOpen: (slug: string) => void;
  onInstall: (slug: string) => void;
  /** Opens the agent with its first sample job filled in. */
  onTry?: (slug: string, task: string) => void;
  /** Every template is in the fleet: "Try this" becomes the main button. */
  allAdded?: boolean;
}) {
  const look = lookFor(template);
  const added = status.phase === "added";
  const firstJob = examplesFor(template)[0];
  return (
    <li className="group/box min-w-0">
      <LitCard
        hue={look.hue}
        className="relative flex h-full min-h-[360px] flex-col overflow-hidden rounded-3xl"
      >
        {/* The whole top is one real button: the card opens its preview. */}
        <button
          type="button"
          onClick={() => onOpen(template.slug)}
          aria-label={`Preview ${template.name}`}
          className="kit-focus flex w-full flex-1 cursor-pointer flex-col items-start rounded-3xl p-6 text-left"
        >
          <span
            className="stage-tile flex h-[84px] w-[84px] items-center justify-center rounded-[24px] transition-transform duration-300 [transition-timing-function:var(--ease-out)] group-hover/box:-translate-y-2 group-hover/box:scale-105 group-focus-within/box:-translate-y-2 motion-reduce:transition-none"
            style={{ "--node": `var(--hue-${look.hue})` } as React.CSSProperties}
          >
            <Icon name={look.icon} className="h-10 w-10 text-[color-mix(in_oklab,var(--node)_55%,white)]" />
          </span>
          <span className="mt-6 inline-block rounded-full border border-white/15 px-2.5 py-0.5 text-xs text-muted">
            {categoryLabel(template.category)}
          </span>
          <span className="font-display mt-2 block text-[28px] font-normal leading-tight text-foreground">{template.name}</span>
          <span className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">{template.description}</span>
          <span className="mt-4 flex flex-wrap gap-1.5">
            {template.tools.length === 0 ? (
              <span className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-xs text-foreground">Writes from what you give it</span>
            ) : (
              template.tools.map((tool) => (
                <span key={tool} className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-xs text-foreground">
                  {toolWords(tool)}
                </span>
              ))
            )}
          </span>
        </button>
        <div className="flex items-center justify-between gap-3 border-t border-white/[0.07] px-6 py-4">
          {added && allAdded && onTry && firstJob ? (
            <Button size="sm" icon="play" onClick={() => onTry(template.slug, firstJob)}>
              Try this
            </Button>
          ) : added ? (
            <StatusPill status="done" label="In your fleet" />
          ) : (
            <Button size="sm" icon="plus" loading={status.phase === "busy"} onClick={() => onInstall(template.slug)}>
              Add to my fleet
            </Button>
          )}
          <span className="room-ink inline-flex items-center gap-1 text-sm">
            Preview
            <Icon
              name="arrow-right"
              className="h-4 w-4 transition-transform duration-200 group-hover/box:translate-x-1 motion-reduce:transition-none"
            />
          </span>
        </div>
        {status.phase === "error" ? (
          <p role="alert" className="px-6 pb-4 text-[13px] text-danger-soft">
            {status.message}
          </p>
        ) : null}
      </LitCard>
    </li>
  );
}
