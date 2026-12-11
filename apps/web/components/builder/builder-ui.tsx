"use client";

// Small pieces shared by the new-agent wizard and the edit drawer.
import { Button, ChoiceGrid, IconButton, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { Term } from "@/components/term";

import { MODEL_FREE_LABEL, modelLabel, toolInfo, type McpServer } from "./builder-logic";

// ---------------------------------------------------------------- tool cards

export function ToolCards({
  names,
  selected,
  onChange,
  disabled,
}: {
  names: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
}) {
  if (names.length === 0) {
    return (
      <p className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm text-muted">
        This server has no tools to offer. Your agent will answer from its instructions only.
      </p>
    );
  }
  return (
    <div role="group" aria-label="Tools" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {names.map((name) => {
        const info = toolInfo(name);
        const on = selected.includes(name);
        return (
          <button
            key={name}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? selected.filter((t) => t !== name) : [...selected, name])}
            className={cx(
              "kit-t kit-focus kit-press kit-lift relative flex min-h-[4.25rem] w-full items-start gap-3 rounded-xl border p-3.5 pr-10 text-left shadow-[var(--e1)]",
              "disabled:cursor-not-allowed disabled:opacity-45",
              on ? "border-accent bg-accent/[0.08]" : "border-hairline bg-surface-1 hover:border-white/20",
            )}
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-hairline bg-white/[0.04]">
              <Icon name={info.icon} className="h-[18px] w-[18px] text-muted" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground">{info.label}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-muted">{info.description}</span>
            </span>
            <span
              aria-hidden
              className={cx(
                "kit-t absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-accent text-white",
                on ? "opacity-100" : "opacity-0",
              )}
            >
              <Icon name="check" className="h-3 w-3" />
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------- MCP

export function McpEditor({
  servers,
  onChange,
  disabled,
}: {
  servers: McpServer[];
  onChange: (next: McpServer[]) => void;
  disabled?: boolean;
}) {
  function update(index: number, field: "name" | "url", value: string) {
    onChange(servers.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  }
  return (
    <div>
      <p className="mb-3 text-[13px] leading-relaxed text-muted">
        {/* The {" "} after </Term> is load-bearing: the JSX transform drops a
            leading space on a text node that contains an HTML entity. */}
        Optional. Point the agent at an <Term k="mcp_server">MCP server</Term>{" "}
        and it picks up that server&apos;s tools with no code change. The name is the label on the agent&apos;s
        card, and the address is the server&apos;s endpoint.
      </p>
      <div className="space-y-2.5">
        {servers.map((server, i) => (
          <div key={i} className="flex items-center gap-2">
            <TextInput
              aria-label={`MCP server ${i + 1} name`}
              value={server.name}
              onChange={(e) => update(i, "name", e.target.value)}
              placeholder="name (for example search)"
              disabled={disabled}
              className="h-10 min-w-0 flex-1 sm:w-40 sm:flex-none"
            />
            <TextInput
              aria-label={`MCP server ${i + 1} address`}
              value={server.url}
              onChange={(e) => update(i, "url", e.target.value)}
              placeholder="https://..."
              disabled={disabled}
              className="h-10 min-w-0 flex-[2]"
            />
            <IconButton
              icon="trash"
              aria-label={`Remove MCP server ${i + 1}`}
              disabled={disabled}
              onClick={() => onChange(servers.filter((_, k) => k !== i))}
            />
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          icon="plus"
          disabled={disabled}
          onClick={() => onChange([...servers, { name: "", url: "" }])}
        >
          Add server
        </Button>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------- model

/** "" is the server default, shown as the free-models line. */
export function ModelChoice({
  value,
  models,
  onChange,
  disabled,
}: {
  value: string;
  models: string[];
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const extra = value && !models.includes(value) && value !== "auto/best-chat" ? [value] : [];
  const options = [
    {
      value: "",
      title: MODEL_FREE_LABEL,
      description: "The server picks a free model and moves to another one if it is busy.",
      icon: "zap" as const,
      hue: "green" as const,
    },
    ...[...models, ...extra].map((m) => ({
      value: m,
      title: modelLabel(m),
      description: "Always use this model.",
      icon: "bot" as const,
      hue: "blue" as const,
    })),
  ];
  // The router alias is the same thing as the default line.
  const shown = value === "auto/best-chat" ? "" : value;
  return (
    <ChoiceGrid
      ariaLabel="Model"
      columns={2}
      value={shown}
      onChange={disabled ? () => {} : onChange}
      options={options.map((o) => ({ ...o, disabled }))}
    />
  );
}
