"use client";

import type { ReactNode } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, IconButton, LinkButton } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import {
  DEMO_SANDBOX_SLUG,
  modelLabel,
  redTeamSummary,
  toolInfo,
  type Agent,
  type RedTeamRun,
} from "./builder-logic";

export type CardAction = "keys" | "redteam" | "versions" | "edit";

function Badge({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "accent" | "cyan" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs",
        tone === "plain" && "border-hairline text-muted",
        tone === "accent" && "border-accent/40 text-[var(--accent-soft)]",
        tone === "cyan" && "border-hue-cyan/30 bg-hue-cyan/10 text-hue-cyan",
      )}
    >
      {children}
    </span>
  );
}

const MAX_TOOL_BADGES = 4;

export function AgentCard({
  agent,
  redTeam,
  confirmingDelete,
  deleting,
  onAction,
  onAskDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  agent: Agent;
  redTeam: RedTeamRun | undefined;
  confirmingDelete: boolean;
  deleting: boolean;
  onAction: (action: CardAction) => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  const a = agent;
  const shownTools = a.tools.slice(0, MAX_TOOL_BADGES);
  const hiddenTools = a.tools.length - shownTools.length;
  const summary = redTeam ? redTeamSummary(redTeam) : null;
  const oneLine = a.description.replace(/\s+/g, " ").trim();

  return (
    <article className="flex h-full flex-col gap-3 rounded-xl border border-hairline bg-surface-1 p-4 shadow-[var(--e1)]">
      <div className="flex items-start gap-3">
        <AgentGlyph slug={a.slug} name={a.name} size="md" className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-[15px] font-medium text-foreground">{a.name}</h3>
            {a.slug === DEMO_SANDBOX_SLUG ? <Badge tone="accent">Demo sandbox</Badge> : null}
            {a.is_builtin ? <Badge>Built-in</Badge> : null}
            {a.runtime === "pydantic-ai" ? <Badge tone="cyan">Pydantic AI</Badge> : null}
          </div>
          {oneLine ? (
            <p className="mt-0.5 truncate text-sm text-muted" title={oneLine}>
              {oneLine}
            </p>
          ) : (
            <p className="mt-0.5 truncate font-mono text-xs text-muted">{a.slug}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {shownTools.map((t) => {
          const info = toolInfo(t);
          return (
            <Badge key={t}>
              <Icon name={info.icon} className="h-3 w-3" />
              {info.label}
            </Badge>
          );
        })}
        {hiddenTools > 0 ? <Badge>+{hiddenTools} more</Badge> : null}
        {a.mcp_servers.map((s, i) => (
          <Badge key={`${s.name}-${i}`}>
            <Icon name="plug" className="h-3 w-3" />
            MCP: {s.name || "server"}
          </Badge>
        ))}
        {a.tools.length === 0 && a.mcp_servers.length === 0 ? <Badge>No tools</Badge> : null}
      </div>

      <p className="flex items-center gap-1.5 text-[13px] text-muted">
        <Icon name="bot" className="h-4 w-4 shrink-0" />
        <span className="min-w-0 truncate">{modelLabel(a.model)}</span>
        {summary ? (
          <span
            className={cx("ml-auto shrink-0 tabular-nums", summary.allRefused ? "text-hue-green" : "text-danger-soft")}
          >
            Refused {summary.refused} of {summary.total}
          </span>
        ) : null}
      </p>

      {confirmingDelete ? (
        <div
          role="alertdialog"
          aria-label={`Delete ${a.name}`}
          className="mt-auto rounded-lg border border-hue-red/35 bg-hue-red/10 p-3"
        >
          <p className="text-sm text-foreground">Delete {a.name}? This cannot be undone.</p>
          <div className="mt-2.5 flex gap-2">
            <Button variant="danger" size="sm" loading={deleting} onClick={onConfirmDelete}>
              Delete
            </Button>
            <Button variant="secondary" size="sm" disabled={deleting} onClick={onCancelDelete}>
              Keep
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <LinkButton
            href={`/agents/${a.slug}`}
            variant="primary"
            size="sm"
            iconRight="arrow-right"
            aria-label={`Open ${a.name} studio`}
          >
            Open studio
          </LinkButton>
          <Button variant="secondary" size="sm" icon="key" onClick={() => onAction("keys")}>
            API keys
          </Button>
          <Button variant="secondary" size="sm" icon="shield" onClick={() => onAction("redteam")}>
            Red-team
          </Button>
          <Button variant="secondary" size="sm" icon="history" onClick={() => onAction("versions")}>
            Versions
          </Button>
          <Button variant="ghost" size="sm" icon={a.is_builtin ? "eye" : "sliders"} onClick={() => onAction("edit")}>
            {a.is_builtin ? "View" : "Edit"}
          </Button>
          {!a.is_builtin ? (
            <IconButton
              icon="trash"
              size="sm"
              aria-label={`Delete ${a.name}`}
              onClick={onAskDelete}
              className="ml-auto"
            />
          ) : null}
        </div>
      )}
    </article>
  );
}
