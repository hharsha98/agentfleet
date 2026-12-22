"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, Field, Select, StatusPill, TextInput, useToast } from "@/components/kit";
import { BUSY_TEXT, detailText } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import { formatUsd, gauge, parseLimit, type Budget, type Gauge, type UsageToday } from "./logic";

export type AgentRef = { id: string; slug: string; name: string };

const BAR_COLOR: Record<Gauge["state"], string> = {
  ok: "bg-accent",
  warn: "bg-hue-amber",
  over: "bg-hue-red",
};

const STATE_WORD: Record<Gauge["state"], string> = {
  ok: "Within the cap",
  warn: "Close to the cap",
  over: "At or over the cap",
};

function GaugeBar({ label, usedText, capText, g }: { label: string; usedText: string; capText: string; g: Gauge }) {
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted">
          {usedText} of {capText}, <span className="text-foreground">{g.percent}%</span>, {STATE_WORD[g.state]}
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${label} used today`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, g.percent)}
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/[0.06]"
      >
        <div
          className={`kit-t h-full w-full origin-left rounded-full ${BAR_COLOR[g.state]}`}
          style={{ transform: `scaleX(${g.fraction})` }}
        />
      </div>
    </div>
  );
}

function capSentence(b: Budget | null): string {
  const parts: string[] = [];
  if (b?.daily_token_limit != null) parts.push(`${b.daily_token_limit.toLocaleString("en-US")} tokens`);
  if (b?.daily_usd_limit != null) parts.push(`$${b.daily_usd_limit}`);
  return parts.join(" and ");
}

function BudgetRow({
  label,
  agentId,
  budget,
  today,
  startEditing,
  readOnly,
  onSaved,
  onCancelNew,
}: {
  label: string;
  agentId: string | null;
  budget: Budget | null;
  /** Only the Global row gets today's real spend, because the server reports today for all agents together. */
  today: UsageToday | null;
  startEditing: boolean;
  /** Public demo: show the cap but offer no way to change it. */
  readOnly: boolean;
  onSaved: () => Promise<void> | void;
  onCancelNew: () => void;
}) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(startEditing);
  const [tokenText, setTokenText] = useState(budget?.daily_token_limit != null ? String(budget.daily_token_limit) : "");
  const [usdText, setUsdText] = useState(budget?.daily_usd_limit != null ? String(budget.daily_usd_limit) : "");
  const [tokenErr, setTokenErr] = useState<string | undefined>();
  const [usdErr, setUsdErr] = useState<string | undefined>();
  const [busy, setBusy] = useState<"save" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function put(tokens: number | null, usd: number | null, kind: "save" | "clear") {
    setBusy(kind);
    setError(null);
    try {
      const res = await apiFetch("/api/v1/budgets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: agentId, daily_token_limit: tokens, daily_usd_limit: usd }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(res.status === 429 ? BUSY_TEXT : detailText(body?.detail, `Could not save (error ${res.status})`));
        return;
      }
      toast({
        title: kind === "clear" ? "Cap removed" : "Budget saved",
        description: label,
        tone: "success",
      });
      setEditing(false);
      if (kind === "clear") {
        setTokenText("");
        setUsdText("");
      }
      await onSaved();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function save() {
    const t = parseLimit(tokenText, "tokens");
    const u = parseLimit(usdText, "usd");
    setTokenErr(t.ok ? undefined : t.error);
    setUsdErr(u.ok ? undefined : u.error);
    if (!t.ok || !u.ok) return;
    void put(t.value, u.value, "save");
  }

  const tokenGauge = today && budget ? gauge(today.tokens, budget.daily_token_limit) : null;
  const usdGauge = today && budget ? gauge(today.cost_usd, budget.daily_usd_limit) : null;
  const hasCap = budget?.daily_token_limit != null || budget?.daily_usd_limit != null;

  return (
    <li className="rounded-xl border border-hairline bg-surface-1 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">{label}</h3>
          {!hasCap && !editing ? <StatusPill status="not-run" label="No cap" /> : null}
        </div>
        {!editing && !readOnly ? (
          <Button size="sm" variant="secondary" icon="sliders" onClick={() => setEditing(true)}>
            {hasCap ? "Edit" : "Set a cap"}
          </Button>
        ) : null}
      </div>

      {!editing ? (
        hasCap ? (
          <div className="mt-3 space-y-3">
            {tokenGauge && budget?.daily_token_limit != null && today ? (
              <GaugeBar
                label="Tokens"
                usedText={today.tokens.toLocaleString("en-US")}
                capText={budget.daily_token_limit.toLocaleString("en-US")}
                g={tokenGauge}
              />
            ) : null}
            {usdGauge && budget?.daily_usd_limit != null && today ? (
              <GaugeBar
                label="Spend"
                usedText={formatUsd(today.cost_usd)}
                capText={`$${budget.daily_usd_limit}`}
                g={usdGauge}
              />
            ) : null}
            {!today ? (
              <p className="text-[13px] text-muted">
                Daily cap: <span className="tabular-nums text-foreground">{capSentence(budget)}</span>
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-2 text-[13px] text-muted">
            No daily cap, so this {agentId ? "agent" : "setup"} can keep going until the model or the demo stops it.
          </p>
        )
      ) : (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Daily token cap" hint="Leave blank for no cap." error={tokenErr}>
              <TextInput
                value={tokenText}
                onChange={(e) => setTokenText(e.target.value)}
                placeholder="none"
                inputMode="numeric"
                className="tabular-nums"
              />
            </Field>
            <Field label="Daily USD cap" hint="Leave blank for no cap." error={usdErr}>
              <TextInput
                value={usdText}
                onChange={(e) => setUsdText(e.target.value)}
                placeholder="none"
                inputMode="decimal"
                className="tabular-nums"
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" loading={busy === "save"} disabled={busy === "clear"}>
              Save
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon="trash"
              loading={busy === "clear"}
              disabled={busy === "save"}
              onClick={() => void put(null, null, "clear")}
            >
              Clear
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => {
                setEditing(false);
                setTokenErr(undefined);
                setUsdErr(undefined);
                setTokenText(budget?.daily_token_limit != null ? String(budget.daily_token_limit) : "");
                setUsdText(budget?.daily_usd_limit != null ? String(budget.daily_usd_limit) : "");
                if (!budget) onCancelNew();
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {error ? (
        <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </li>
  );
}

/** Budgets as gauges with inline edit. Save and clear use PUT /api/v1/budgets as before. */
export function BudgetGauges({
  today,
  budgets,
  agents,
  readOnly = false,
  onSaved,
}: {
  today: UsageToday | null;
  budgets: Budget[];
  agents: AgentRef[];
  /** True on the public demo: caps are shown, not editable. */
  readOnly?: boolean;
  onSaved: () => Promise<void> | void;
}) {
  const [pending, setPending] = useState<string[]>([]);
  const [addId, setAddId] = useState("");

  const globalBudget = budgets.find((b) => b.agent_id === null) ?? null;
  const agentBudgets = budgets.filter((b) => b.agent_id !== null);
  const used = new Set(agentBudgets.map((b) => b.agent_id));
  const available = agents.filter((a) => !used.has(a.id) && !pending.includes(a.id));

  return (
    <div>
      <ul className="space-y-3">
        {/* Keys include the budget id so a saved row remounts with fresh values. */}
        <BudgetRow
          key={`global-${globalBudget?.id ?? "none"}`}
          label="Everyone together"
          agentId={null}
          budget={globalBudget}
          today={today}
          startEditing={false}
          readOnly={readOnly}
          onSaved={onSaved}
          onCancelNew={() => {}}
        />
        {agentBudgets.map((b) => (
          <BudgetRow
            key={`${b.agent_id}-${b.id}`}
            label={b.agent_slug ?? (b.agent_id as string)}
            agentId={b.agent_id}
            budget={b}
            today={null}
            startEditing={false}
            readOnly={readOnly}
            onSaved={onSaved}
            onCancelNew={() => {}}
          />
        ))}
        {pending.map((id) => (
          <BudgetRow
            key={`pending-${id}`}
            label={agents.find((a) => a.id === id)?.slug ?? id}
            agentId={id}
            budget={null}
            today={null}
            startEditing
            readOnly={readOnly}
            onSaved={async () => {
              setPending((p) => p.filter((x) => x !== id));
              await onSaved();
            }}
            onCancelNew={() => setPending((p) => p.filter((x) => x !== id))}
          />
        ))}
      </ul>

      {agentBudgets.length > 0 ? (
        <p className="mt-3 text-xs leading-relaxed text-muted">
          Today&apos;s use is counted for all agents together, so only the first row shows how full it is.
        </p>
      ) : null}

      {!readOnly && available.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="w-full sm:w-72">
            <Field label="Add a cap for one agent">
              <Select value={addId} onChange={(e) => setAddId(e.target.value)}>
                <option value="">Choose an agent</option>
                {available.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.slug})
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button
            variant="secondary"
            icon="plus"
            disabled={!addId}
            onClick={() => {
              setPending((p) => [...p, addId]);
              setAddId("");
            }}
          >
            Add
          </Button>
        </div>
      ) : null}
    </div>
  );
}
