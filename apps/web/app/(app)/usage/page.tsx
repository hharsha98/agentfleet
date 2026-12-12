"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { BarChart } from "@/components/dash/bar-chart";
import { BUSY_TEXT } from "@/components/dash/format";
import { Panel } from "@/components/dash/panel";
import { Icon } from "@/components/landing/icons";
import { Button, Segmented, Skeleton } from "@/components/kit";
import { PageHeader } from "@/components/page-header";
import { AgentBars } from "@/components/usage/agent-bars";
import { BudgetGauges, type AgentRef } from "@/components/usage/budget-gauges";
import { HeroStats } from "@/components/usage/hero-stats";
import {
  cleanBudgets,
  cleanDaily,
  cleanSummary,
  formatUsd,
  samplesExcluded,
  shortDate,
  type Budget,
  type UsageDaily,
  type UsageSummary,
} from "@/components/usage/logic";
import { apiFetch } from "@/lib/api";
import { loadPublicConfig } from "@/lib/public-config";

const DEMO_BUDGETS_NOTE =
  "Budgets are fixed in the public demo, so one visitor can't stop everyone's runs. Run Agent Fleet yourself to change them.";

const OFFLINE_NOTE =
  "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4">
      <p className="flex items-start gap-2 text-sm text-danger-soft">
        <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
        {message}
      </p>
      <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

export default function UsagePage() {
  // null = still loading (or failed, see the error), never a fake zero.
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [daily, setDaily] = useState<UsageDaily[] | null>(null);
  const [budgets, setBudgets] = useState<Budget[] | null>(null);
  const [agents, setAgents] = useState<AgentRef[]>([]);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [metric, setMetric] = useState<"tokens" | "cost">("tokens");
  // True on the shared public demo, where budgets can be read but not changed.
  const [demo, setDemo] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/usage/summary");
      if (res.ok) {
        const s = cleanSummary(await res.json().catch(() => null));
        setSummary(s);
        setSummaryError(s ? null : "The usage numbers came back in a shape we could not read.");
      } else {
        setSummaryError(res.status === 429 ? BUSY_TEXT : OFFLINE_NOTE);
      }
    } catch {
      setSummaryError(OFFLINE_NOTE);
    }
  }, []);

  const loadDaily = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/usage/daily?days=14");
      if (res.ok) {
        setDaily(cleanDaily(await res.json().catch(() => [])));
        setDailyError(null);
      } else {
        setDailyError(res.status === 429 ? BUSY_TEXT : OFFLINE_NOTE);
      }
    } catch {
      setDailyError(OFFLINE_NOTE);
    }
  }, []);

  const loadBudgets = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/budgets");
      if (res.ok) {
        setBudgets(cleanBudgets(await res.json().catch(() => [])));
        setBudgetError(null);
      } else {
        setBudgetError(res.status === 429 ? BUSY_TEXT : OFFLINE_NOTE);
      }
    } catch {
      setBudgetError(OFFLINE_NOTE);
    }
  }, []);

  const loadAgents = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/agents");
      if (!res.ok) return;
      const data = await res.json().catch(() => []);
      if (!Array.isArray(data)) return;
      setAgents(
        data
          .filter((a) => a && typeof a.id === "string" && typeof a.slug === "string")
          .map((a) => ({ id: a.id, slug: a.slug, name: typeof a.name === "string" ? a.name : a.slug })),
      );
    } catch {
      /* the add-a-cap picker just stays hidden */
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount idiom: state is only set after the awaited requests resolve.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSummary();
    void loadDaily();
    void loadBudgets();
    void loadAgents();
    void loadPublicConfig().then((cfg) => setDemo(cfg.demoLogin));
  }, [loadSummary, loadDaily, loadBudgets, loadAgents]);

  const chartData = useMemo(
    () =>
      (daily ?? []).map((d) => ({
        label: shortDate(d.date),
        value: metric === "tokens" ? d.tokens : d.cost_usd,
        tooltip:
          metric === "tokens"
            ? `${shortDate(d.date)}: ${d.tokens.toLocaleString("en-US")} tokens`
            : `${shortDate(d.date)}: ${formatUsd(d.cost_usd)}`,
      })),
    [daily, metric],
  );
  const anyDailyActivity = (daily ?? []).some((d) => d.tokens > 0 || d.cost_usd > 0);
  const excluded = samplesExcluded(summary, daily ?? []);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="gauge" />}
        hue="blue"
        title="Usage & cost"
        description="What your agents used, per agent and per day. Set a daily cap so an agent cannot overspend."
      />
      {excluded ? <p className="mt-3 text-xs text-muted">Real activity only; seeded sample data is excluded.</p> : null}

      <div className="mt-6">
        {summary ? (
          <HeroStats today={summary.today} />
        ) : summaryError ? (
          <ErrorBox
            message={summaryError}
            onRetry={() => {
              setSummaryError(null);
              void loadSummary();
            }}
          />
        ) : (
          <div aria-busy="true">
            <Skeleton className="h-40 w-full rounded-xl" />
          </div>
        )}
      </div>

      <Panel title="Per agent" description="Last 7 days. The longest bar is the busiest agent." className="mt-4" delay={40} hue="blue">
        {summary ? (
          <AgentBars agents={summary.per_agent} />
        ) : summaryError ? (
          <p className="text-[13px] text-muted">Shown once the usage numbers load.</p>
        ) : (
          <div aria-busy="true" className="space-y-3">
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>
        )}
      </Panel>

      <Panel
        title="Last 14 days"
        action={
          <Segmented
            ariaLabel="Chart shows"
            value={metric}
            onChange={(v) => setMetric(v as "tokens" | "cost")}
            options={[
              { value: "tokens", label: "Tokens" },
              { value: "cost", label: "Cost" },
            ]}
          />
        }
        className="mt-4"
        delay={80}
        hue="blue"
      >
        {daily === null && !dailyError ? (
          <div aria-busy="true">
            <Skeleton className="h-40 w-full rounded-lg" />
          </div>
        ) : daily === null ? (
          <ErrorBox
            message={dailyError ?? OFFLINE_NOTE}
            onRetry={() => {
              setDailyError(null);
              void loadDaily();
            }}
          />
        ) : !anyDailyActivity ? (
          <div className="rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
            <p className="text-sm font-semibold">No usage in the last 14 days</p>
            <p className="mx-auto mt-1 max-w-xs text-[13px] text-muted">The chart appears once an agent replies.</p>
          </div>
        ) : (
          <BarChart
            data={chartData}
            hue={metric === "tokens" ? "blue" : "violet"}
            title={`Daily ${metric} over the last 14 days`}
            desc="One bar per day. Hover a bar for its exact value."
            height={170}
            valueFormatter={(v) => (metric === "tokens" ? v.toLocaleString("en-US") : formatUsd(v))}
          />
        )}
      </Panel>

      <Panel
        title="Budgets"
        description="Daily caps. Once an agent hits its cap, it replies with a budget message instead of calling the model."
        className="mt-4"
        delay={120}
        hue="blue"
      >
        {demo ? (
          <p role="note" className="mb-4 max-w-3xl text-[13px] leading-relaxed text-warn-soft">
            {DEMO_BUDGETS_NOTE}
          </p>
        ) : null}
        <p className="mb-4 max-w-3xl text-[13px] leading-relaxed text-muted">
          {demo ? "" : "Leave a box blank for no cap. "}Before each reply, the server adds up what the agent has used since 00:00 UTC and
          checks it against the agent&apos;s own cap, then the Global cap. The tally starts again at 00:00 UTC.
        </p>
        {budgets === null && !budgetError ? (
          <div aria-busy="true" className="space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ) : budgets === null ? (
          <ErrorBox
            message={budgetError ?? OFFLINE_NOTE}
            onRetry={() => {
              setBudgetError(null);
              void loadBudgets();
            }}
          />
        ) : (
          <BudgetGauges
            today={summary?.today ?? null}
            budgets={budgets}
            agents={agents}
            readOnly={demo}
            onSaved={async () => {
              await Promise.all([loadBudgets(), loadSummary()]);
            }}
          />
        )}
      </Panel>
    </main>
  );
}
