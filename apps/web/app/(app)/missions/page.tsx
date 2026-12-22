"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/kit";
import { plainDuration } from "@/components/mission/board-logic";
import { BoardPlaceholder, BoardTab } from "@/components/mission/board-tab";
import type { ComposerState } from "@/components/mission/composer";
import { HistoryTab } from "@/components/mission/history-tab";
import { isTerminalStatus, type MissionTask } from "@/components/mission/helpers";
import { LaunchErrorBar, MissionHead } from "@/components/mission/mission-head";
import { TOUR } from "@/components/mission/tour-steps";
import { StartTab } from "@/components/mission/start-tab";
import { useMissionReplay, useNow, useRecordedIndex } from "@/components/mission/use-mission-hooks";
import { useLaunch } from "@/components/mission/use-launch";
import { useMissions } from "@/components/mission/use-missions";
import { useTaskActions } from "@/components/mission/use-task-actions";
import { EmptyRoom, Room, RoomHeader, RoomTabPanel, RoomTabs, useRoomTab } from "@/components/room";

const TABS = ["start", "board", "history"] as const;

export default function MissionsPage() {
  const m = useMissions();
  const recordedIndex = useRecordedIndex();
  const replay = useMissionReplay();
  const [tab, setTab] = useRoomTab(TABS, "start");
  const [composer, setComposer] = useState<ComposerState>({ recipeId: null, text: "", values: {} });
  const [wantDemo, setWantDemo] = useState(false);
  const { refreshRuns, select, close, runs } = m;

  const launch = useLaunch(
    useCallback(
      (id: string) => {
        replay.stop();
        select(id);
        setTab("board");
        void refreshRuns(true);
      },
      [replay, select, setTab, refreshRuns],
    ),
  );

  // Links from other rooms: ?run=<id>, ?goal=<text>, ?demo=1. Read once, then clean the address.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const run = q.get("run");
    const goal = q.get("goal");
    /* eslint-disable react-hooks/set-state-in-effect -- reads the address once on mount */
    if (run) { select(run); setTab("board"); }
    if (goal) setComposer({ recipeId: null, text: goal.slice(0, 2000), values: {} });
    if (q.get("demo") === "1") setWantDemo(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    if (goal || q.has("demo")) {
      const url = new URL(window.location.href);
      ["goal", "demo"].forEach((k) => url.searchParams.delete(k));
      window.history.replaceState(window.history.state, "", url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  // The open mission lives in the address (?run=<id>): reload, back and shared links reopen it.
  const addressReady = useRef(false);
  useEffect(() => {
    const first = !addressReady.current;
    addressReady.current = true;
    if (first && !m.selected) return; // the mount effect above reads ?run= first
    const url = new URL(window.location.href);
    if (m.selected) url.searchParams.set("run", m.selected);
    else url.searchParams.delete("run");
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [m.selected]);

  const playRecording = useCallback(
    (key: string, speed: number) => {
      close();
      setTab("board");
      void replay.start(key, speed);
    },
    [close, setTab, replay],
  );
  useEffect(() => {
    if (wantDemo && recordedIndex && recordedIndex.length > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- starts the recording once the list is known
      setWantDemo(false);
      playRecording(recordedIndex[0].key, 3);
    }
  }, [wantDemo, recordedIndex, playRecording]);

  // The History tab wants a fresh list (the 15 second limit still applies).
  useEffect(() => {
    if (tab === "history") void refreshRuns();
  }, [tab, refreshRuns]);

  const shown = replay.active ? replay.run : m.detail;
  const tasks: MissionTask[] = useMemo(
    () => (shown?.tasks ?? []).map((t) => ({ ...t, depends_on: t.depends_on ?? [], heal_log: t.heal_log ?? [] })),
    [shown],
  );
  const readOnly = replay.active;
  const liveClock = useNow(!!shown && !readOnly && !isTerminalStatus(shown.status));
  const nowMs = readOnly ? replay.nowMs : liveClock;
  const historyNow = useNow(m.runsLoaded, 30_000);
  const actions = useTaskActions({ runId: m.selected, tasks, readOnly, setDetail: m.setDetail, restartPolling: m.restartPolling });
  const boardOpen = !!m.selected || replay.active || replay.loading;
  const firstRec = recordedIndex?.[0] ?? null;

  const closeBoard = () => { replay.stop(); close(); setTab("start"); };
  const openRun = (id: string) => { replay.stop(); select(id); setTab("board"); };
  const tabs = [
    { id: "start", label: "Start", icon: "rocket" as const },
    { id: "board", label: "Live board", icon: "layers" as const },
    { id: "history", label: "History", icon: "history" as const, count: m.runsLoaded && runs.length > 0 ? runs.length : undefined },
  ];

  return (
    <Room id="missions">
      {tab === "board" && boardOpen ? (
        <MissionHead run={shown} />
      ) : (
        <RoomHeader
          lead="Describe what you want done. A team of agents splits it into steps, works through them on a live board, and asks you where it matters."
          actions={
            tab === "start" ? (
              firstRec ? (
                <Button
                  size="lg"
                  icon="play"
                  variant={composer.recipeId || composer.text.trim() ? "secondary" : "primary"}
                  loading={replay.loading}
                  onClick={() => playRecording(firstRec.key, 3)}
                >
                  {firstRec.real_duration_ms != null ? `Watch one first, ${plainDuration(firstRec.real_duration_ms / 3)}` : "Watch one first"}
                </Button>
              ) : undefined
            ) : (
              <Button size="lg" icon="rocket" onClick={() => setTab("start")}>
                Start a mission
              </Button>
            )
          }
          tour={{ id: "missions", steps: TOUR }}
        />
      )}

      <div className={tab === "board" && boardOpen ? "mt-1" : "mt-6 sm:mt-8"}>
        <RoomTabs tabs={tabs} value={tab} onChange={setTab} ariaLabel="Missions" />

        {tab !== "start" && launch.error ? (
          <LaunchErrorBar message={launch.error} busy={launch.busy} onRetry={launch.retry} onDismiss={launch.dismiss} />
        ) : null}

        <RoomTabPanel id="start" active={tab === "start"}>
          <StartTab
            composer={composer}
            setComposer={setComposer}
            busy={launch.busy} error={launch.error} onDismissError={launch.dismiss}
            onLaunch={(g) => void launch.launch(g)}
            recorded={recordedIndex}
            replayLoading={replay.loading} replayError={replay.error} onReplay={playRecording}
          />
        </RoomTabPanel>

        <RoomTabPanel id="board" active={tab === "board"}>
          {!boardOpen ? (
            <EmptyRoom
              picture="missions"
              title="No mission is open"
              body="Start one, or open an earlier mission from the history. Its board shows up here."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button icon="rocket" onClick={() => setTab("start")}>Start a mission</Button>
                  <Button variant="secondary" icon="history" onClick={() => setTab("history")}>Open the history</Button>
                </div>
              }
            />
          ) : shown ? (
            <BoardTab
              key={shown.id}
              run={shown}
              tasks={tasks}
              nowMs={nowMs}
              replay={replay}
              actions={actions}
              busy={launch.busy}
              canWatchRecorded={!!firstRec && !replay.active}
              onLaunch={(g) => void launch.launch(g)}
              onNewMission={closeBoard}
              onClose={closeBoard}
              onWatchRecorded={() => firstRec && playRecording(firstRec.key, 3)}
            />
          ) : (
            <BoardPlaceholder error={m.detailError} onRetry={() => { m.clearDetailError(); m.restartPolling(); }} onClose={closeBoard} />
          )}
        </RoomTabPanel>

        <RoomTabPanel id="history" active={tab === "history"}>
          <HistoryTab
            runs={runs}
            loaded={m.runsLoaded}
            loadError={m.loadError}
            nowMs={historyNow}
            summaries={m.summaries}
            onOpen={openRun}
            onRetry={() => void refreshRuns(true)} onStart={() => setTab("start")}
            onWatch={firstRec ? () => playRecording(firstRec.key, 3) : null}
          />
        </RoomTabPanel>
      </div>
    </Room>
  );
}
