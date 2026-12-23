"use client";

import { useCallback, useEffect, useState } from "react";

import { BUSY_TEXT } from "@/components/dash/format";
import { Button, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { Room, RoomHeader, RoomPanel, RoomSection, RoomTabPanel, RoomTabs, useRoomTab } from "@/components/room";
import { AgentBars } from "@/components/usage/agent-bars";
import { BudgetGauges, type AgentRef } from "@/components/usage/budget-gauges";
import { CostCalculator } from "@/components/usage/cost-calculator";
import { DayChart, type Metric } from "@/components/usage/day-chart";
import { LimitPreview } from "@/components/usage/limit-preview";
import { LimitsStage } from "@/components/usage/limits-stage";
import { cleanBudgets, cleanDaily, cleanSummary, samplesExcluded, type Budget, type UsageDaily, type UsageSummary } from "@/components/usage/logic";
import { TodayFacts } from "@/components/usage/today-facts";
import { UsageStage } from "@/components/usage/usage-stage";
import { apiFetch } from "@/lib/api";
import { loadPublicConfig } from "@/lib/public-config";

const TABS = ["overview", "cost", "limits"] as const;

const DEMO_BUDGETS_NOTE = "Limits are fixed in the demo so nobody can stop everyone's agents. Slide the preview below to see what a limit would do.";
const OFFLINE_NOTE = "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";

function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4">
      <p className="flex items-start gap-2 text-sm text-danger-soft">
        <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
        {message}
      </p>
      <Button size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export default function UsagePage() {
  const [tab, setTab] = useRoomTab(TABS, "overview");
  // null = still loading (or failed, see the error), never a fake zero.
  const [summary, setSummary] = useState<UsageSummary | null>(null);
  const [daily, setDaily] = useState<UsageDaily[] | null>(null);
  const [budgets, setBudgets] = useState<Budget[] | null>(null);
  const [agents, setAgents] = useState<AgentRef[]>([]);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>("tokens");
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const [demo, setDemo] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
      const res = await apiFetch("/api/v1/usage/daily?days=30");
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

  async function refresh() {
    setRefreshing(true);
    await Promise.all([loadSummary(), loadDaily(), loadBudgets()]);
    setRefreshing(false);
  }

  /** Opens the overview and brings one part of it into view. */
  function goTo(id: string) {
    setTab("overview");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }), 60);
  }

  const excluded = samplesExcluded(summary, daily ?? []);
  const loadingTop = summary === null && !summaryError;

  return (
    <Room id="usage">
      <RoomHeader
        lead="See how much your agents used today, which ones used it, and what the same work would cost elsewhere."
        actions={
          <Button variant="secondary" icon="refresh" loading={refreshing} onClick={() => void refresh()}>
            Refresh the numbers
          </Button>
        }
        tour={{
          id: "usage",
          steps: [
            {
              target: "stage",
              title: "Today at a glance",
              body: "The ring shows how much of today's limit is used. The agents around it did the most work this week. Press one to open it.",
            },
            { target: "chart", title: "Day by day", body: "Press any bar to read that day. Switch between tokens and cost, or between 7, 14 and 30 days." },
            { target: "calc", title: "What it would cost elsewhere", body: "Move the sliders to see a monthly price for your own numbers." },
            { target: "limits", title: "The limits", body: "Every question passes three limits. Press one to close it and read what a visitor would see." },
          ],
        }}
      >
        <div data-tour="stage">
          <UsageStage
            summary={summary}
            budgets={budgets}
            failed={summaryError !== null}
            onDays={() => goTo("usage-days")}
            onEveryone={() => goTo("usage-agents")}
          />
        </div>
      </RoomHeader>

      <div className="mt-10">
        <RoomTabs
          ariaLabel="Usage"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "overview", label: "Today and history", icon: "chart-column" },
            { id: "cost", label: "What it would cost", icon: "trending-up" },
            { id: "limits", label: "Limits", icon: "gauge" },
          ]}
        />

        <RoomTabPanel id="overview" active={tab === "overview"}>
          <div className="space-y-8">
            {summary ? (
              <TodayFacts today={summary.today} budgets={budgets} />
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
                <Skeleton className="h-[120px] w-full rounded-2xl" />
              </div>
            )}

            {daily ? (
              <div id="usage-days" className="scroll-mt-24">
                <DayChart daily={daily} days={days} onDays={setDays} metric={metric} onMetric={setMetric} />
              </div>
            ) : dailyError && summaryError ? null : dailyError ? (
              <ErrorBox
                message={dailyError}
                onRetry={() => {
                  setDailyError(null);
                  void loadDaily();
                }}
              />
            ) : (
              <div aria-busy="true">
                <Skeleton className="h-[330px] w-full rounded-2xl" />
              </div>
            )}

            <div id="usage-agents" className="scroll-mt-24">
              <RoomPanel title="Who used it" hint="The last 7 days, busiest first. Press an agent to open it.">
                {summary ? (
                  <AgentBars agents={summary.per_agent} />
                ) : loadingTop ? (
                  <div aria-busy="true" className="space-y-3">
                    <Skeleton className="h-12 w-full rounded-lg" />
                    <Skeleton className="h-12 w-full rounded-lg" />
                  </div>
                ) : (
                  <p className="text-[13px] text-muted">Shown once the numbers load.</p>
                )}
              </RoomPanel>
            </div>
            {excluded ? <p className="text-xs text-muted">Real activity only. Sample data is left out.</p> : null}
          </div>
        </RoomTabPanel>

        <RoomTabPanel id="cost" active={tab === "cost"}>
          <CostCalculator startQuestions={summary && summary.today.messages > 0 ? summary.today.messages : null} />
          <p className="mt-3 text-xs text-muted">Example prices only. Your own provider&apos;s price list is what counts.</p>
        </RoomTabPanel>

        <RoomTabPanel id="limits" active={tab === "limits"}>
          {budgets ? (
            <LimitsStage budgets={budgets} today={summary?.today ?? null} />
          ) : budgetError ? (
            <ErrorBox
              message={budgetError}
              onRetry={() => {
                setBudgetError(null);
                void loadBudgets();
              }}
            />
          ) : (
            <div aria-busy="true">
              <Skeleton className="h-[300px] w-full rounded-3xl" />
            </div>
          )}

          <RoomSection title="The daily caps" hint="Once a cap is reached, agents answer with a short message.">
            {demo ? (
              <p role="note" className="mb-4 max-w-3xl text-[13px] leading-relaxed text-muted">
                {DEMO_BUDGETS_NOTE}
              </p>
            ) : null}
            {demo && summary ? <LimitPreview todayTokens={summary.today.tokens} /> : null}
            {budgets ? (
              <BudgetGauges today={summary?.today ?? null} budgets={budgets} agents={agents} readOnly={demo} onSaved={loadBudgets} />
            ) : budgetError ? null : (
              <div aria-busy="true">
                <Skeleton className="h-24 w-full rounded-xl" />
              </div>
            )}
          </RoomSection>
        </RoomTabPanel>
      </div>
    </Room>
  );
}
