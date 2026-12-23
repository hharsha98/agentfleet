"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { BUSY_TEXT, detailText } from "@/components/dash/format";
import { useNow } from "@/components/dash/use-now";
import { Button, useToast } from "@/components/kit";
import { Arena, ModelChooser } from "@/components/playground/arena";
import { cleanUsage } from "@/components/playground/compare";
import { DuelMetrics } from "@/components/playground/duel-metrics";
import {
  addVote,
  duelTitle,
  duelVerdict,
  EMPTY_SCORE,
  finishedFirst,
  isLongAnswer,
  laneAnswered,
  laneElapsedMs,
  modelFace,
  otherThan,
  parseScore,
  pickTwo,
  SCORE_KEY,
  type Lane,
  type LengthChoice,
  type Score,
  type Vote,
} from "@/components/playground/duel-logic";
import { DuelLane } from "@/components/playground/lane";
import { TASKS } from "@/components/playground/presets";
import { SavedDuels, cleanSaved, type SavedDuel } from "@/components/playground/saved-duels";
import { TaskPanel, type AgentChoice } from "@/components/playground/task-panel";
import { useDuel, type DuelRecord } from "@/components/playground/use-duel";
import { VotePanel } from "@/components/playground/vote-panel";
import { Room, RoomHeader, RoomTabPanel, RoomTabs, useRoomTab } from "@/components/room";
import { apiFetch } from "@/lib/api";

const TABS = ["duel", "saved"] as const;
const OFFLINE_NOTE = "The service is not answering. On the hosted demo it may be waking up (10 to 20 seconds). Try again in a moment.";

type AgentRow = AgentChoice & { model: string };

function cleanAgents(data: unknown): AgentRow[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((a) => a && typeof a.id === "string" && typeof a.model === "string")
    .map((a) => ({
      id: a.id as string,
      name: typeof a.name === "string" ? a.name : "Agent",
      model: a.model as string,
      system_prompt: typeof a.system_prompt === "string" ? a.system_prompt : "",
    }));
}

export default function PlaygroundPage() {
  const { toast } = useToast();
  const now = useNow(60_000);
  const [tab, setTab] = useRoomTab(TABS, "duel");
  const { state, now: clock, running, start, retry, open, reset } = useDuel();

  // The first ready task is already picked, so one press starts a duel.
  const [task, setTask] = useState(TASKS[0].message);
  const [taskId, setTaskId] = useState<string | null>(TASKS[0].id);
  const [system, setSystem] = useState("");
  const [temperature, setTemperature] = useState(0.7);
  const [length, setLength] = useState<LengthChoice>("medium");
  const [modelA, setModelA] = useState("");
  const [modelB, setModelB] = useState("");
  const [blind, setBlind] = useState(false);
  const [choosing, setChoosing] = useState<"a" | "b" | null>(null);
  const [expanded, setExpanded] = useState(false);

  const [models, setModels] = useState<string[]>([]);
  const [agents, setAgents] = useState<AgentRow[]>([]);
  const [saved, setSaved] = useState<SavedDuel[] | null>(null);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [vote, setVote] = useState<Vote | null>(null);
  const [score, setScore] = useState<Score>(EMPTY_SCORE);
  const [saveTitle, setSaveTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [wasSaved, setWasSaved] = useState(false);
  const duelTop = useRef<HTMLDivElement>(null);

  const loadSaved = useCallback(async () => {
    try {
      const res = await apiFetch("/api/v1/playground/experiments");
      if (res.ok) {
        setSaved(cleanSaved(await res.json().catch(() => [])));
        setSavedError(null);
      } else {
        setSavedError(res.status === 429 ? BUSY_TEXT : OFFLINE_NOTE);
      }
    } catch {
      setSavedError(OFFLINE_NOTE);
    }
  }, []);

  // Fetch-on-mount idiom: state is only set after the awaited requests resolve.
  useEffect(() => {
    const url = new URL(window.location.href);
    const given = url.searchParams.get("prompt");
    if (given) {
      url.searchParams.delete("prompt");
      window.history.replaceState(window.history.state, "", url);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTask(given.slice(0, 8000));
      setTaskId(null);
    }
    try {
      setScore(parseScore(window.localStorage.getItem(SCORE_KEY)));
    } catch {
      /* site data is blocked: start with an empty score */
    }
    void (async () => {
      try {
        const [m, a] = await Promise.all([apiFetch("/api/v1/playground/models"), apiFetch("/api/v1/agents")]);
        if (m.ok) {
          const body = await m.json().catch(() => null);
          const list: string[] = Array.isArray(body?.models) ? body.models.filter((x: unknown): x is string => typeof x === "string") : [];
          setModels(list);
          setModelA((c) => c || list[0] || "");
          setModelB((c) => c || list[1] || list[0] || "");
        }
        if (a.ok) setAgents(cleanAgents(await a.json().catch(() => [])));
      } catch {
        /* the model cards explain what to do when the list is empty */
      }
    })();
    void loadSaved();
  }, [loadSaved]);

  const record = state.record;
  const voted = vote !== null;
  const blindHidden = Boolean(record?.blind) && !voted;
  const laneModels: [string, string] = record ? record.models : [modelA, modelB];
  const first = finishedFirst(state.a, state.b);
  const bothAnswered = laneAnswered(state.a) && laneAnswered(state.b);
  const anyLong = isLongAnswer(state.a.output) || isLongAnswer(state.b.output);
  const sameModel = modelA !== "" && modelA === modelB;
  const canStart = task.trim().length > 0 && modelA !== "" && modelB !== "" && !sameModel;

  const hint = !task.trim()
    ? "Pick a task below first."
    : sameModel
      ? "Choose two different models."
      : modelA === "" || modelB === ""
        ? "Choose a model for each side."
        : "Both models start at the same moment.";

  function pickTask(id: string) {
    const t = TASKS.find((x) => x.id === id);
    if (!t) return;
    setTaskId(id);
    setTask(t.message);
    if (t.system) setSystem(t.system);
  }

  function setModel(side: "a" | "b", model: string) {
    if (side === "a") {
      setModelA(model);
      if (model === modelB) setModelB(otherThan(models, model));
    } else {
      setModelB(model);
      if (model === modelA) setModelA(otherThan(models, model));
    }
    if (record) reset();
    setVote(null);
    setWasSaved(false);
  }

  function surprise() {
    const pair = pickTwo(models, [modelA, modelB]);
    if (!pair) return;
    setModelA(pair[0]);
    setModelB(pair[1]);
    if (record) reset();
    setVote(null);
  }

  function startDuel() {
    if (!canStart || running) return;
    setVote(null);
    setWasSaved(false);
    setSaveTitle("");
    setChoosing(null);
    setExpanded(false);
    start({ task, system, temperature, length }, modelA, modelB, blind);
    setTab("duel");
    window.setTimeout(() => duelTop.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 80);
  }

  function castVote(v: Vote) {
    if (vote || !record) return;
    setVote(v);
    const next = addVote(score, v, record.models[0], record.models[1]);
    setScore(next);
    try {
      window.localStorage.setItem(SCORE_KEY, JSON.stringify(next));
    } catch {
      /* the score just does not stick */
    }
  }

  const laneWith = useMemo(
    () => (lane: Lane): Lane => (laneAnswered(lane) ? { ...lane, usage: { ...lane.usage, latency_ms: laneElapsedMs(lane, 0) || lane.usage.latency_ms } } : lane),
    [],
  );

  async function saveDuel() {
    if (!record || !bothAnswered || !state.a.usage || !state.b.usage || saving) return;
    setSaving(true);
    try {
      const ua = laneWith(state.a).usage!;
      const ub = laneWith(state.b).usage!;
      const res = await apiFetch("/api/v1/playground/experiments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: duelTitle(record.setup.task, saveTitle),
          system_prompt: record.setup.system,
          user_message: record.setup.task,
          variant_a: { model: record.models[0], temperature: record.setup.temperature, output: state.a.output, usage: ua },
          variant_b: { model: record.models[1], temperature: record.setup.temperature, output: state.b.output, usage: ub },
        }),
      });
      if (res.ok) {
        setWasSaved(true);
        toast({ title: "Duel saved", description: "Find it under Saved duels.", tone: "success" });
        void loadSaved();
      } else {
        const body = await res.json().catch(() => null);
        toast({ title: "Could not save", description: res.status === 429 ? BUSY_TEXT : detailText(body?.detail, "Please try again."), tone: "error" });
      }
    } catch {
      toast({ title: "Could not save", description: "We could not reach the server.", tone: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function openSaved(id: string) {
    if (openingId) return;
    setOpeningId(id);
    try {
      const res = await apiFetch(`/api/v1/playground/experiments/${encodeURIComponent(id)}`);
      if (!res.ok) {
        toast({ title: "Could not open it", description: res.status === 429 ? BUSY_TEXT : "That duel could not be loaded.", tone: "error" });
        return;
      }
      const body = await res.json();
      const lane = (v: { output?: unknown; usage?: unknown } | undefined): Lane => {
        const usage = cleanUsage(v?.usage);
        const t0 = Date.now();
        return {
          status: "done",
          output: typeof v?.output === "string" ? v.output : "",
          usage,
          error: null,
          startedAt: t0 - (usage?.latency_ms ?? 0),
          endedAt: t0,
        };
      };
      const va = body?.variant_a;
      const vb = body?.variant_b;
      const rec: DuelRecord = {
        setup: {
          task: typeof body?.user_message === "string" ? body.user_message : "",
          system: typeof body?.system_prompt === "string" ? body.system_prompt : "",
          temperature: typeof va?.temperature === "number" ? va.temperature : 0.7,
          length,
        },
        models: [typeof va?.model === "string" ? va.model : "", typeof vb?.model === "string" ? vb.model : ""],
        blind: false,
      };
      setTask(rec.setup.task);
      setSystem(rec.setup.system);
      setTemperature(rec.setup.temperature);
      setTaskId(null);
      setModelA(rec.models[0]);
      setModelB(rec.models[1]);
      setVote(null);
      setWasSaved(true);
      open(rec, lane(va), lane(vb));
      setTab("duel");
      toast({ title: "Duel reopened", description: typeof body?.title === "string" ? body.title : undefined, tone: "info" });
    } catch {
      toast({ title: "Could not open it", description: "We could not reach the server.", tone: "error" });
    } finally {
      setOpeningId(null);
    }
  }

  function swapSides() {
    if (!record || blindHidden) return;
    const rec: DuelRecord = { ...record, models: [record.models[1], record.models[0]] };
    setModelA(rec.models[0]);
    setModelB(rec.models[1]);
    open(rec, state.b, state.a);
  }

  const arenaState = (lane: Lane) => (lane.status === "running" ? "active" : lane.status === "done" ? "done" : lane.status === "error" ? "failed" : "idle");
  const shownTask = record ? record.setup.task : task;
  const taskTitle = TASKS.find((t) => t.message === shownTask)?.title ?? (shownTask.trim() ? "Your own task" : "No task yet");
  const laneName = (i: 0 | 1) => (blindHidden ? `Model ${i === 0 ? "A" : "B"}` : modelFace(laneModels[i]).name);

  return (
    <Room id="playground">
      <RoomHeader
        lead="Give two AI models the same task. See who answers faster, who writes better and who costs less."
        tour={{
          id: "playground",
          steps: [
            { target: "arena", title: "Two models", body: "Press a tile to choose its model, then press Start between them." },
            { target: "task", title: "One task", body: "Pick a ready task or write your own. Both models get exactly the same words." },
            { target: "vote", title: "You decide", body: "After the duel, say which answer was better. The score stays in this browser." },
          ],
        }}
      />

      <div className="mt-10">
        <RoomTabs
          ariaLabel="Playground"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "duel", label: "The duel", icon: "git-branch" },
            { id: "saved", label: "Saved duels", icon: "bookmark", count: saved?.length || undefined },
          ]}
        />

        <RoomTabPanel id="duel" active={tab === "duel"}>
          <div className="scroll-mt-24 space-y-8" ref={duelTop}>
            <div>
              <Arena
                a={{ model: laneModels[0], state: arenaState(state.a) }}
                b={{ model: laneModels[1], state: arenaState(state.b) }}
                blind={blind}
                hidden={blindHidden}
                choosing={choosing}
                onChoose={(s) => !running && setChoosing(s)}
                onBlind={setBlind}
                onSurprise={surprise}
                onStart={startDuel}
                phase={running ? "running" : record ? "over" : "ready"}
                taskTitle={taskTitle}
                elapsedMs={Math.max(laneElapsedMs(state.a, clock), laneElapsedMs(state.b, clock))}
                verdict={duelVerdict(state.a, state.b, laneName(0), laneName(1))}
                canStart={canStart}
                hint={hint}
                canSurprise={models.length >= 2}
              />
              {choosing ? (
                <ModelChooser
                  side={choosing}
                  models={models}
                  value={choosing === "a" ? modelA : modelB}
                  other={choosing === "a" ? modelB : modelA}
                  agentModels={agents}
                  onPick={(m) => setModel(choosing, m)}
                  onClose={() => setChoosing(null)}
                />
              ) : null}
            </div>

            {record ? (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-y border-hairline py-4">
                <p className="min-w-0 flex-1 basis-64 text-sm">
                  <span className="text-muted">Both were asked: </span>
                  <span className="text-foreground">{duelTitle(record.setup.task, "")}{record.setup.task.trim().length > duelTitle(record.setup.task, "").length ? "\u2026" : ""}</span>
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  icon="pencil"
                  disabled={running}
                  onClick={() => {
                    reset();
                    setVote(null);
                    setWasSaved(false);
                  }}
                >
                  Change the task
                </Button>
              </div>
            ) : (
              <div data-tour="task">
                <TaskPanel
                  task={task}
                  taskId={taskId}
                  onTask={(t) => {
                    setTask(t);
                    setTaskId(null);
                  }}
                  onPickTask={pickTask}
                  system={system}
                  onSystem={setSystem}
                  temperature={temperature}
                  onTemperature={setTemperature}
                  length={length}
                  onLength={setLength}
                  agents={agents}
                  disabled={running}
                />
              </div>
            )}

            {record ? (
              <div className="grid gap-5 lg:grid-cols-2">
                <DuelLane side="a" lane={state.a} model={laneModels[0]} hidden={blindHidden} now={clock} first={first === "a"} expanded={expanded} otherOk={state.b.status === "done"} onRetry={() => retry("a")} />
                <DuelLane side="b" lane={state.b} model={laneModels[1]} hidden={blindHidden} now={clock} first={first === "b"} expanded={expanded} otherOk={state.a.status === "done"} onRetry={() => retry("b")} />
              </div>
            ) : null}

            {anyLong && bothAnswered ? (
              <div className="-mt-4 text-center">
                <Button variant="ghost" size="sm" icon={expanded ? "minimize" : "maximize"} onClick={() => setExpanded((v) => !v)}>
                  {expanded ? "Show shorter answers" : "Show the whole answers"}
                </Button>
              </div>
            ) : null}

            {bothAnswered && record ? (
              <>
                <DuelMetrics
                  a={{ usage: laneWith(state.a).usage!, output: state.a.output, model: record.models[0] }}
                  b={{ usage: laneWith(state.b).usage!, output: state.b.output, model: record.models[1] }}
                />
                <VotePanel
                  vote={vote}
                  onVote={castVote}
                  score={score}
                  models={record.models}
                  revealed={!blindHidden}
                  saveTitle={saveTitle}
                  onSaveTitle={setSaveTitle}
                  titleHint={duelTitle(record.setup.task, "")}
                  saving={saving}
                  saved={wasSaved}
                  onSave={() => void saveDuel()}
                  onAgain={() => {
                    setModelA(record.blind ? modelA : record.models[0]);
                    setModelB(record.blind ? modelB : record.models[1]);
                    startDuel();
                  }}
                  onSwap={swapSides}
                  canSave={!blindHidden}
                  blindHidden={blindHidden}
                />
              </>
            ) : state.a.status === "done" && state.b.status === "error" || state.b.status === "done" && state.a.status === "error" ? (
              <p className="text-center text-sm text-muted">One side answered and one did not. Try the failed side again to get the comparison.</p>
            ) : null}
          </div>
        </RoomTabPanel>

        <RoomTabPanel id="saved" active={tab === "saved"}>
          <SavedDuels
            duels={saved}
            error={savedError}
            openingId={openingId}
            now={now}
            onOpen={(id) => void openSaved(id)}
            onRetry={() => {
              setSavedError(null);
              void loadSaved();
            }}
            onStart={() => setTab("duel")}
          />
        </RoomTabPanel>
      </div>
    </Room>
  );
}
