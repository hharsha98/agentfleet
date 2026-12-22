"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useNow } from "@/components/dash/use-now";
import { ClockDial } from "@/components/automations/clock-dial";
import { localZone } from "@/components/automations/cron-sentence";
import type { DialJob } from "@/components/automations/dial-points";
import { DoorbellTab } from "@/components/automations/doorbell";
import { relevantInfoLine, runnerIsOff } from "@/components/automations/info";
import { JobList } from "@/components/automations/job-list";
import {
  SentenceBuilder,
  type Prefill,
} from "@/components/automations/sentence-builder";
import { useAutomations } from "@/components/automations/use-automations";
import { Button, Skeleton } from "@/components/kit";
import {
  Room,
  RoomHeader,
  RoomTabPanel,
  RoomTabs,
  useRoomTab,
  type RoomTabItem,
} from "@/components/room";
import type { ScheduledRun } from "@/components/automations/types";
import { apiFetch } from "@/lib/api";

const TAB_IDS = ["build", "doorbell", "jobs"] as const;
type TabId = (typeof TAB_IDS)[number];

function titleCase(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** The agent's display name for a slug, or a readable guess when the list cannot be read. */
async function agentNameFor(slug: string): Promise<string> {
  try {
    const res = await apiFetch("/api/v1/agents");
    if (res.ok) {
      const list = (await res.json().catch(() => [])) as {
        slug?: unknown;
        name?: unknown;
      }[];
      const hit = Array.isArray(list)
        ? list.find((a) => a.slug === slug)
        : undefined;
      if (hit && typeof hit.name === "string" && hit.name) return hit.name;
    }
  } catch {
    // Fall through to the readable guess.
  }
  return titleCase(slug);
}

const noopSubscribe = () => () => {};

export default function AutomationsPage() {
  const now = useNow();
  // The clock and the time zone only exist in the browser; the server draws a placeholder.
  const ready = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const data = useAutomations();
  const [tab, setTab] = useRoomTab(TAB_IDS, "build");
  const [zone, setZone] = useState("UTC");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ScheduledRun | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const [builderKey, setBuilderKey] = useState(0);
  const builderRef = useRef<HTMLDivElement>(null);

  // The visitor's own clock is only known in the browser.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setZone(localZone());
  }, []);

  // ?agent= and ?prompt= fill the sentence. Read once, then tidy the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const agent = url.searchParams.get("agent");
    const prompt = url.searchParams.get("prompt");
    if (!agent && !prompt) return;
    url.searchParams.delete("agent");
    url.searchParams.delete("prompt");
    window.history.replaceState(window.history.state, "", url);
    let cancelled = false;
    void (async () => {
      const agentName = agent ? await agentNameFor(agent) : undefined;
      if (cancelled) return;
      setPrefill({ agentName, task: prompt ?? undefined });
      setBuilderKey((k) => k + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const planned = runnerIsOff(data.info);
  const smallPrint = relevantInfoLine(data.info);

  const jobs: DialJob[] = useMemo(
    () =>
      (data.schedules ?? [])
        .filter((s) => s.enabled)
        .map((s) => ({ id: s.id, name: s.name, cron: s.cron })),
    [data.schedules],
  );

  const goBuild = useCallback(() => {
    setTab("build");
    requestAnimationFrame(() =>
      builderRef.current?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      }),
    );
  }, [setTab]);

  function openJob(id: string) {
    setSelectedId(id);
    setTab("jobs");
  }

  function showOnDial(id: string) {
    setSelectedId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function startEdit(job: ScheduledRun) {
    setEditing(job);
    setPrefill(null);
    setBuilderKey((k) => k + 1);
    goBuild();
  }

  function leaveEdit() {
    setEditing(null);
    setBuilderKey((k) => k + 1);
  }

  const tabs: RoomTabItem[] = [
    { id: "build", label: "Pick a time", icon: "clock" },
    { id: "doorbell", label: "On an event", icon: "bell" },
    {
      id: "jobs",
      label: "Your jobs",
      icon: "list-checks",
      count: data.schedules?.length,
    },
  ];

  return (
    <Room id="automations">
      <RoomHeader
        lead="Pick a time and say what to do. The fleet does it for you, and the dial shows when. Or let another program ring a doorbell."
        actions={
          <Button icon="plus" onClick={goBuild}>
            Set up a job
          </Button>
        }
        tour={{
          id: "automations",
          steps: [
            {
              target: "dial",
              title: "A clock of your jobs",
              body: "The hand is the time now. Every job that is switched on is a glowing dot at its time. The bright one runs next.",
            },
            {
              target: "sentence",
              title: "Finish the sentence",
              body: "Press a coloured part of the sentence to change it: when, what time, and what the fleet should do.",
            },
            {
              target: "doorbell-picture",
              title: "Or let a program ring",
              body: "A doorbell starts a mission whenever another program calls its address.",
            },
          ],
        }}
      >
        {ready ? (
          <ClockDial
            jobs={jobs}
            now={now}
            zone={zone}
            selectedId={selectedId}
            onSelect={openJob}
            onAdd={goBuild}
            planned={planned}
            loading={data.schedules === null && !data.schedError}
          />
        ) : (
          <Skeleton height={560} className="rounded-3xl" />
        )}
      </RoomHeader>

      {ready ? (
        <div className="mt-8 sm:mt-10" ref={builderRef}>
          <RoomTabs
            tabs={tabs}
            value={tab}
            onChange={(id) => setTab(id as TabId)}
            ariaLabel="Automations"
          />

          <RoomTabPanel id="build" active={tab === "build"}>
            <div className="room-panel p-5 sm:p-8">
              <SentenceBuilder
                key={builderKey}
                zone={zone}
                now={now}
                info={data.info}
                editing={editing}
                prefill={prefill}
                onSaved={({ edited }) => {
                  void data.refreshSchedules();
                  if (edited) {
                    setEditing(null);
                    setBuilderKey((k) => k + 1);
                    setTab("jobs");
                  }
                }}
                onCancelEdit={leaveEdit}
                onShowDial={showOnDial}
                planned={planned}
              />
              {smallPrint ? (
                <p className="mt-6 border-t border-hairline pt-4 text-[13px] leading-relaxed text-muted">
                  {smallPrint}
                </p>
              ) : null}
            </div>
          </RoomTabPanel>

          <RoomTabPanel id="doorbell" active={tab === "doorbell"}>
            <DoorbellTab
              webhooks={data.webhooks}
              error={data.hookError}
              origin={data.origin}
              now={now}
              onChanged={data.refreshWebhooks}
              onRemoved={data.removeWebhook}
              onRetry={data.refreshWebhooks}
            />
          </RoomTabPanel>

          <RoomTabPanel id="jobs" active={tab === "jobs"}>
            <JobList
              schedules={data.schedules}
              error={data.schedError}
              now={now}
              zone={zone}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onEdit={startEdit}
              onToggle={data.toggle}
              onDeleted={data.removeSchedule}
              onRetry={data.refreshSchedules}
              onAdd={goBuild}
              planned={planned}
              footnote={
                [planned ? smallPrint : null, data.demo ? "Shared demo: jobs here are visible to every visitor and may be cleared." : null]
                  .filter(Boolean)
                  .join(" ") || null
              }
            />
          </RoomTabPanel>
        </div>
      ) : null}
    </Room>
  );
}
