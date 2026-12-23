"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import {
  EmptyRoom,
  Room,
  RoomHeader,
  RoomTabPanel,
  RoomTabs,
  useRoomTab,
  type TourStep,
} from "@/components/room";

import { DetailsFold, TrustFold } from "./lab-details";
import { LabEmails } from "./lab-emails";
import { LabHistory } from "./lab-history";
import { buildChartPoints, findCandidate, rollbackTarget } from "./lab-logic";
import { LabPlaybook } from "./lab-playbook";
import { LoopStage, PlayerBar } from "./lab-stage";
import {
  LOOP_STEPS,
  costLine,
  cyclesLeft,
  cyclesLeftLine,
  emailMarks,
  stepOfEvent,
  verdictHeadline,
  type LoopStepId,
} from "./lab-story";
import { LabVerdict } from "./lab-verdict";
import type { Playbook } from "./types";
import { useLab, type Note } from "./use-lab";

const TABS = ["emails", "playbook", "verdict", "time"] as const;

const LEAD =
  "A small team of AI agents answers customer emails. A checker marks every reply, a coach rewrites the team's instructions, and you decide if the new version gets used.";

const TOUR: TourStep[] = [
  {
    target: "stage",
    title: "The loop",
    body: "The team tries, gets marked, learns from its mistakes and tries again. Each step lights up as it happens.",
  },
  {
    target: "player",
    title: "Watch it happen",
    body: "Play a real cycle that was recorded earlier. Pause it, step back and forward, or change the speed.",
  },
  {
    target: "work",
    title: "Look closer",
    body: "Open any test email, read what the coach changed, check the verdict and see how the playbook grew.",
  },
];

const NOTE_STYLE: Record<Note["kind"], string> = {
  ok: "border-hue-green/30 bg-hue-green/10 text-hue-green",
  info: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue",
  limit: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber",
  error: "border-hue-red/30 bg-hue-red/10 text-hue-red",
};

function Skeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the lab" className="grid gap-4">
      <div className="h-[460px] animate-pulse-soft rounded-3xl bg-surface-1" />
      <div className="h-40 animate-pulse-soft rounded-2xl bg-surface-1" />
    </div>
  );
}

export function LabClient() {
  const lab = useLab();
  const { state, cycle, source, beats, shown, running, replay, recorded } = lab;
  const [tab, setTab] = useRoomTab(TABS, "emails");
  // The visitor's pick on the "Over time" chart is only valid for the candidate that was current then.
  const [pick, setPick] = useState<{ key: string; forCandidate: string | null } | null>(null);

  // What is left today is a fact about now, also while a recording is on screen.
  const limits = lab.realState?.limits ?? state?.limits;
  const left = cyclesLeft(limits);
  const noneLeft = left === 0;
  const replaying = source === "recorded";
  const canRun = !running && !lab.busy && !noneLeft;

  const runButton = (variant: "primary" | "secondary") => (
    <Button
      variant={variant}
      icon="zap"
      disabled={!canRun}
      onClick={() => void lab.start()}
      title={noneLeft ? "No cycles are left today" : undefined}
    >
      {running ? "A cycle is running" : "Run a new cycle"}
    </Button>
  );

  const playing = replaying && replay.playing;
  const stageRef = useRef<HTMLDivElement>(null);
  // On a phone the stage starts below the screen: bring it up when the recording starts.
  const playRecorded = () => {
    lab.playReplay();
    const el = stageRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top >= 59 && top < window.innerHeight - 120) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  };
  /** The cycle on screen is the one that is running, not the recording. */
  const live = running && !replaying;
  const actions = recorded ? (
    <>
      <Button
        icon={playing ? "pause" : "play"}
        onClick={() => {
          if (playing) {
            lab.pauseReplay();
            return;
          }
          setTab("emails");
          playRecorded();
        }}
      >
        {playing
          ? "Pause"
          : replaying && replay.pos > 0 && replay.pos < beats.length
            ? "Continue the recording"
            : "Play the recorded cycle"}
      </Button>
      {runButton("secondary")}
    </>
  ) : (
    runButton("primary")
  );

  // Wait for the recording too: it opens first, and the page must not switch to it later.
  if (!state || lab.loading) {
    const failed = !lab.loading && lab.stateError;
    return (
      <Room id="lab">
        <RoomHeader lead={LEAD}>{failed ? null : <Skeleton />}</RoomHeader>
        {failed ? (
          <div className="mt-12">
            <EmptyRoom
              icon="alert-triangle"
              title="The lab could not load"
              body={failed}
              action={
                <Button variant="secondary" icon="refresh" onClick={() => void lab.retryState()}>
                  Try again
                </Button>
              }
            />
          </div>
        ) : null}
      </Room>
    );
  }

  const candidate = findCandidate(state.generations);
  const champion: Playbook | null =
    state.champion ?? state.generations.find((g) => g.status === "champion") ?? null;
  const points = buildChartPoints(state.generations, cycle);

  const defaultKey = candidate?.id ?? champion?.id ?? points[points.length - 1]?.key ?? null;
  const pickKey =
    pick && pick.forCandidate === (candidate?.id ?? null) && points.some((p) => p.key === pick.key)
      ? pick.key
      : null;
  const selectedKey = pickKey ?? defaultKey;
  const selected = state.generations.find((g) => g.id === selectedKey) ?? null;
  const parent =
    (selected?.parent_id ? state.generations.find((g) => g.id === selected.parent_id) : null) ??
    (selected && selected.status === "candidate" && champion && champion.id !== selected.id ? champion : null);

  function selectGeneration(key: string) {
    setPick({ key, forCandidate: candidate?.id ?? null });
    const gen = state?.generations.find((g) => g.id === key);
    if (gen?.cycle_id && !running && source === "real" && cycle?.id !== gen.cycle_id) {
      void lab.viewCycle(gen.cycle_id);
    }
  }

  const cycleDone = !!cycle && cycle.status !== "running";
  const proposed = cycle?.candidate_id ? (state.generations.find((g) => g.id === cycle.candidate_id) ?? null) : null;
  const decided = proposed?.status === "champion" ? "used" : proposed?.status === "rejected" ? "kept" : null;
  const decisionWaiting = source === "real" && cycleDone && proposed?.status === "candidate";
  const marks = emailMarks(cycle, state.cases);

  // A real playbook may wait for a decision while the recording is on screen.
  const realWaiting =
    source === "recorded" &&
    !!lab.realState &&
    !!lab.realCycle &&
    lab.realCycle.status !== "running" &&
    lab.realState.generations.some((g) => g.status === "candidate" && g.id === lab.realCycle?.candidate_id);

  const missingNote =
    source === "recorded" && cycleDone && cycle?.candidate_id && !candidate
      ? "This recording does not include the new playbook's text, so the comparison cannot be shown. Everything else is from the real run."
      : null;

  const jump = (id: LoopStepId) => {
    const at = beats.findIndex((b) => LOOP_STEPS.findIndex((s) => s.id === b.step) >= LOOP_STEPS.findIndex((s) => s.id === id));
    lab.seekReplay(at >= 0 ? at + 1 : 0);
  };

  const phaseLabel = cycle?.phase ? LOOP_STEPS.find((s) => s.id === stepOfEvent({ phase: cycle.phase, kind: "output" }))?.label : null;

  // Nothing to see before a cycle has ended: play it, or jump straight to how it ended.
  const seeIt = recorded ? (
    <div className="flex flex-wrap justify-center gap-3">
      <Button
        icon="play"
        onClick={() => {
          playRecorded();
          setTab("emails");
        }}
      >
        Play the recorded cycle
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          lab.showSource("recorded");
          lab.seekReplay(beats.length);
        }}
      >
        Show me how it ended
      </Button>
    </div>
  ) : (
    runButton("primary")
  );

  const emptyVerdict = (
    <EmptyRoom
      picture="lab"
      title="No verdict yet"
      body={
        recorded
          ? "A verdict shows up when a cycle ends. The recording costs nothing: play it, or jump to the end."
          : "A verdict shows up when a cycle ends. Run one to see whether the new playbook is better."
      }
      action={seeIt}
    />
  );

  const notes: { key: string; kind: Note["kind"]; text: string; retry?: () => void; retryLabel?: string }[] = [];
  if (lab.startNote) notes.push({ key: "start", kind: lab.startNote.kind, text: lab.startNote.text, retry: lab.startNote.kind === "error" ? () => void lab.start() : undefined, retryLabel: "Try again" });
  if (lab.pollError) notes.push({ key: "poll", kind: "error", text: lab.pollError, retry: lab.retryWatch, retryLabel: "Reconnect" });
  if (lab.stateError) notes.push({ key: "state", kind: "info", text: `${lab.stateError} The recording still works.` });

  return (
    <Room id="lab">
      <RoomHeader
        lead={LEAD}
        actions={actions}
        tour={{ id: "lab", steps: TOUR }}
        align="start"
      >
        <div ref={stageRef} className="scroll-mt-20">
        <LoopStage
          beats={beats}
          shown={shown}
          source={source}
          running={live}
          playing={playing}
          decisionWaiting={decisionWaiting}
          generation={champion?.generation ?? null}
          onJump={jump}
        />
        </div>
        <PlayerBar
          source={source}
          beats={beats}
          shown={shown}
          recorded={recorded}
          replay={replay}
          cycle={cycle}
          running={running}
          hasRealCycle={lab.hasRealCycle}
          onPlay={playRecorded}
          onPause={lab.pauseReplay}
          onStep={lab.stepReplay}
          onSeek={lab.seekReplay}
          onRestart={lab.restartReplay}
          onSpeed={lab.setReplaySpeed}
          onSource={lab.showSource}
        />
        <div className="mt-4 border-t border-white/[0.07] pt-3 text-[13px] leading-snug text-muted" data-testid="run-info">
          <p className="text-balance">
            <span className="text-foreground">Run a real one.</span> {costLine(limits)}{" "}
            <span className={noneLeft ? "text-hue-amber" : ""}>{cyclesLeftLine(limits)}</span>
          </p>
          {noneLeft && recorded ? (
            <p className="mt-1">You can still watch the recorded cycle as often as you like.</p>
          ) : null}
        </div>
        {notes.map((n) => (
          <div
            key={n.key}
            role={n.kind === "error" || n.kind === "limit" ? "alert" : "status"}
            className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm ${NOTE_STYLE[n.kind]}`}
          >
            <span>{n.text}</span>
            {n.retry ? (
              <Button size="sm" variant="secondary" onClick={n.retry}>
                {n.retryLabel}
              </Button>
            ) : null}
            {n.kind === "limit" && recorded && source === "real" ? (
              <Button size="sm" variant="secondary" icon="play" onClick={playRecorded}>
                Watch the recording instead
              </Button>
            ) : null}
          </div>
        ))}
      </RoomHeader>

      <div className="mt-14 sm:mt-16" data-tour="work">
        {realWaiting ? (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hue-amber/30 bg-hue-amber/[0.07] p-4 text-sm text-foreground"
          >
            <span>Not part of this recording: a real cycle left a new playbook that waits for your decision.</span>
            <Button size="sm" variant="secondary" onClick={() => lab.showSource("real")}>
              Show it
            </Button>
          </div>
        ) : null}

        {cycleDone && tab !== "verdict" && (source === "real" || shown >= beats.length) ? (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-white/[0.04] p-4 text-sm text-foreground"
          >
            <span className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 room-ink" />
              {cycle?.status === "failed" ? "The cycle did not finish." : `The ${replaying ? "recorded " : ""}cycle is finished: ${verdictHeadline(cycle?.verdict).toLowerCase()}.`}
            </span>
            <Button size="sm" onClick={() => setTab("verdict")}>
              See the verdict
            </Button>
          </div>
        ) : null}
        {live && phaseLabel ? <span className="sr-only">Now: {phaseLabel}</span> : null}

        <RoomTabs
          ariaLabel="Lab"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "emails", label: "The emails", short: "Emails", icon: "mail" },
            { id: "playbook", label: "The playbook", short: "Playbook", icon: "scroll-text" },
            { id: "verdict", label: "The verdict", short: "Verdict", icon: "scale" },
            { id: "time", label: "Over time", icon: "trending-up" },
          ]}
        />
        <div className="pt-8">
          <RoomTabPanel id="emails" active={tab === "emails"}>
            <LabEmails state={state} cycle={cycle} marks={marks} />
          </RoomTabPanel>
          <RoomTabPanel id="playbook" active={tab === "playbook"}>
            <LabPlaybook before={parent} after={selected} note={missingNote} />
          </RoomTabPanel>
          <RoomTabPanel id="verdict" active={tab === "verdict"}>
            <LabVerdict
              cycle={cycle}
              candidate={proposed}
              decided={decided}
              marks={marks}
              replaying={replaying}
              running={live}
              busy={lab.busy}
              note={lab.actionNote}
              rollbackTo={source === "real" ? rollbackTarget(champion, state.generations) : null}
              empty={emptyVerdict}
              onDismissNote={lab.dismissActionNote}
              onPromote={(id) => void lab.promote(id)}
              onReject={(id) => void lab.reject(id)}
              onRollback={() => void lab.rollback()}
              onReset={() => void lab.reset()}
            />
            <div className="mt-6">
              <TrustFold state={state} />
            </div>
          </RoomTabPanel>
          <RoomTabPanel id="time" active={tab === "time"}>
            <LabHistory
              points={points}
              selectedKey={selectedKey}
              championKey={champion?.id ?? null}
              onSelect={selectGeneration}
              onOpenPlaybook={() => setTab("playbook")}
              empty={live ? undefined : seeIt}
            />
          </RoomTabPanel>
        </div>
      </div>

      <div className="mt-14 sm:mt-16">
        <DetailsFold state={state} cycle={cycle} beats={beats} shown={shown} running={live} limits={state.limits} />
      </div>
    </Room>
  );
}
