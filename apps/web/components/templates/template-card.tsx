"use client";

import { Icon, IconTile } from "@/components/landing/icons";
import { Button, LinkButton, StatusPill } from "@/components/kit";
import { toolWords } from "@/lib/studio-presets";

import { categoryLabel, lookFor, type Template } from "./meta";

export type InstallStatus = {
  phase: "idle" | "busy" | "added" | "error";
  /** Why it is added: freshly installed, or it was already there. */
  how?: "new" | "already";
  agentSlug?: string;
  message?: string;
};

/** Installed-state controls shared by the card and the preview drawer. */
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
    return (
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill status="done" label={status.how === "already" ? "Already in your fleet" : "Added to your fleet"} />
        <LinkButton size={size} variant="secondary" iconRight="arrow-right" href={`/agents/${status.agentSlug ?? template.slug}`}>
          Open studio
        </LinkButton>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Button size={size} icon="plus" loading={status.phase === "busy"} onClick={() => onInstall(template.slug)}>
        {status.phase === "error" ? "Try again" : "Install agent"}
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
  onInstall,
  onPreview,
}: {
  template: Template;
  status: InstallStatus;
  onInstall: (slug: string) => void;
  onPreview: (slug: string) => void;
}) {
  const look = lookFor(template);
  return (
    <li className="kit-t kit-lift flex flex-col rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <IconTile icon={look.icon} hue={look.hue} />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold tracking-tight">{template.name}</h3>
          <span className="mt-0.5 inline-block rounded-full border border-hairline px-2 py-0.5 text-[11px] text-muted">
            {categoryLabel(template.category)}
          </span>
        </div>
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-muted">{template.description}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {template.tools.length === 0 ? (
          <span className="rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-muted">Writes from what you give it</span>
        ) : (
          template.tools.map((tool) => (
            <span key={tool} className="rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-foreground">
              {toolWords(tool)}
            </span>
          ))
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <InstallControls template={template} status={status} onInstall={onInstall} size="sm" />
        <Button size="sm" variant="ghost" icon="eye" onClick={() => onPreview(template.slug)}>
          Preview
        </Button>
      </div>
    </li>
  );
}
