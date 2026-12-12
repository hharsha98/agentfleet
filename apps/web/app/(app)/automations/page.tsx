"use client";

import { useCallback, useEffect, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { useNow } from "@/components/dash/use-now";
import { scheduleInfoLines, type ScheduleInfo } from "@/components/automations/info";
import { NextUp } from "@/components/automations/next-up";
import { ScheduleBuilder } from "@/components/automations/schedule-builder";
import { ScheduleCard } from "@/components/automations/schedule-card";
import { WebhookCard } from "@/components/automations/webhook-card";
import { WebhookForm } from "@/components/automations/webhook-form";
import {
  cleanSchedules,
  cleanWebhooks,
  type ScheduledRun,
  type Webhook,
} from "@/components/automations/types";
import { Icon, IconTile } from "@/components/landing/icons";
import { Button, Skeleton } from "@/components/kit";
import { PageHeader } from "@/components/page-header";
import { apiFetch } from "@/lib/api";
import { absoluteApiUrl, loadPublicConfig } from "@/lib/public-config";

const OFFLINE_NOTE =
  "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";
const BUSY_NOTE = "The service is busy. Try again in a minute.";

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <Skeleton className="h-36 w-full rounded-xl" />
      <Skeleton className="h-36 w-full rounded-xl" />
    </div>
  );
}

function ListError({ message, onRetry }: { message: string; onRetry: () => void }) {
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

function EmptyList({ icon, title, text }: { icon: "clock" | "webhook"; title: string; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-white/15 px-4 py-8 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-surface-1 text-muted">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      <p className="text-sm font-semibold">{title}</p>
      <p className="max-w-xs text-[13px] text-muted">{text}</p>
    </div>
  );
}

export default function AutomationsPage() {
  const now = useNow();
  // null = still loading, [] = loaded and empty. They look different on purpose.
  const [schedules, setSchedules] = useState<ScheduledRun[] | null>(null);
  const [webhooks, setWebhooks] = useState<Webhook[] | null>(null);
  const [schedError, setSchedError] = useState<string | null>(null);
  const [hookError, setHookError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [demo, setDemo] = useState(false);
  // null = unknown (older server returns 404, or the request failed): shows a neutral line.
  const [info, setInfo] = useState<ScheduleInfo | null>(null);

  const refreshSchedules = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/schedules");
      if (res.ok) {
        setSchedules(cleanSchedules(await res.json().catch(() => [])));
        setSchedError(null);
      } else {
        setSchedError(res.status === 429 ? BUSY_NOTE : OFFLINE_NOTE);
      }
    } catch {
      setSchedError(OFFLINE_NOTE);
    }
  }, []);

  const refreshWebhooks = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/webhooks");
      if (res.ok) {
        setWebhooks(cleanWebhooks(await res.json().catch(() => [])));
        setHookError(null);
      } else {
        setHookError(res.status === 429 ? BUSY_NOTE : OFFLINE_NOTE);
      }
    } catch {
      setHookError(OFFLINE_NOTE);
    }
  }, []);

  useEffect(() => {
    // Fetch-on-mount idiom: state is only set after the awaited request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshSchedules();
    void refreshWebhooks();
    apiFetch("/api/v1/schedules/info")
      .then(async (res) => setInfo(res.ok ? ((await res.json().catch(() => null)) as ScheduleInfo | null) : null))
      .catch(() => setInfo(null));
    loadPublicConfig().then((cfg) => {
      setOrigin(absoluteApiUrl(cfg.apiUrl));
      setDemo(cfg.demoLogin);
    });
  }, [refreshSchedules, refreshWebhooks]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="clock" />}
        hue="violet"
        title="Automations"
        description="Agents that run without you. A schedule starts a mission at a set time, a webhook starts one when another tool calls it."
      />

      {demo ? (
        <p className="mt-4 text-[13px] text-muted">
          Shared demo: automations here are visible to every visitor and may be cleared.
        </p>
      ) : null}

      <div className="mt-6">
        <NextUp schedules={schedules ?? []} now={now} onChanged={refreshSchedules} />
      </div>

      <Panel title="How it works" className="mt-6" delay={80} hue="violet">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex items-start gap-3 sm:flex-1">
            <IconTile icon="clock" hue="violet" />
            <div className="min-w-0">
              <p className="text-sm font-medium">Schedules</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                Pick a time and a goal. A mission starts when it is due.
              </p>
              <ul className="mt-1 space-y-1 text-[13px] leading-relaxed text-muted">
                {scheduleInfoLines(info).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="flex items-start gap-3 sm:flex-1">
            <IconTile icon="webhook" hue="cyan" />
            <div className="min-w-0">
              <p className="text-sm font-medium">Webhooks</p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
                Another tool calls your webhook address with its secret, and what it sends replaces {"{payload}"} in
                your goal. Send test tries a sample.
              </p>
            </div>
          </div>
        </div>
      </Panel>

      <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <Panel title="Schedules" description="Run a goal at a set time." delay={120} hue="violet">
          <ScheduleBuilder onCreated={refreshSchedules} />

          <div className="mt-6">
            {schedules === null && !schedError ? (
              <ListSkeleton />
            ) : schedules === null ? (
              <ListError message={schedError ?? OFFLINE_NOTE} onRetry={refreshSchedules} />
            ) : schedules.length === 0 ? (
              <EmptyList icon="clock" title="No automations yet" text="Create one above and it will be listed here with its next run." />
            ) : (
              <>
                {schedError ? <p className="mb-3 text-[13px] text-danger-soft">{schedError}</p> : null}
                <ul className="space-y-3">
                  {schedules.map((s) => (
                    <ScheduleCard key={s.id} schedule={s} now={now} onChanged={refreshSchedules} />
                  ))}
                </ul>
              </>
            )}
          </div>
        </Panel>

        <Panel title="Webhooks" description="Start a mission from another tool." delay={160} hue="violet">
          <WebhookForm onCreated={refreshWebhooks} />

          <div className="mt-6">
            {webhooks === null && !hookError ? (
              <ListSkeleton />
            ) : webhooks === null ? (
              <ListError message={hookError ?? OFFLINE_NOTE} onRetry={refreshWebhooks} />
            ) : webhooks.length === 0 ? (
              <EmptyList icon="webhook" title="No webhooks yet" text="Create one above to get an address other tools can call." />
            ) : (
              <>
                {hookError ? <p className="mb-3 text-[13px] text-danger-soft">{hookError}</p> : null}
                <ul className="space-y-3">
                  {webhooks.map((w) => (
                    <WebhookCard key={w.id} webhook={w} origin={origin} now={now} onChanged={refreshWebhooks} />
                  ))}
                </ul>
              </>
            )}
          </div>
        </Panel>
      </div>
    </main>
  );
}
