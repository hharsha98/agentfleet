"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { listAgents, listRuns } from "@/components/evals/api";
import { ExamBoard, scrollToId, type EvalTab } from "@/components/evals/exam-board";
import { lastRealRun, type EvalAgent, type RunSummary } from "@/components/evals/logic";
import type { GradeMap } from "@/components/evals/student-picker";
import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { EmptyRoom, Room, RoomHeader, useRoomTab } from "@/components/room";
import { AGENT_GROUPS, agentGroup } from "@/lib/studio-presets";

const TABS = ["exam", "attack", "history"] as const;
const DEFAULT_AGENT = "deep-research";

/** Built-ins in team order first, then the ones people made. */
function lineup(agents: EvalAgent[]): EvalAgent[] {
  const rank = (a: EvalAgent) => {
    const i = AGENT_GROUPS.indexOf(agentGroup(a.slug) as (typeof AGENT_GROUPS)[number]);
    return i === -1 ? AGENT_GROUPS.length : i;
  };
  return [...agents].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

export default function EvalsPage() {
  const [agents, setAgents] = useState<EvalAgent[]>([]);
  const [agentId, setAgentId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [grades, setGrades] = useState<GradeMap>({});
  const [gradesLoading, setGradesLoading] = useState(false);
  const [tab, setTab] = useRoomTab(TABS, "exam");
  const wanted = useRef<string | null>(null);

  // ?agent= picks the student once; then the address is cleaned.
  useEffect(() => {
    const url = new URL(window.location.href);
    const given = url.searchParams.get("agent");
    if (given) {
      wanted.current = given;
      url.searchParams.delete("agent");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  const refreshAgents = useCallback(async () => {
    const res = await listAgents();
    if (res.ok) {
      const list = lineup(res.value);
      setAgents(list);
      const want = wanted.current;
      const hit = want ? list.find((a) => a.slug === want || a.id === want) : undefined;
      setAgentId((current) =>
        list.some((a) => a.id === current) ? current : (hit ?? list.find((a) => a.slug === DEFAULT_AGENT) ?? list[0])?.id ?? "",
      );
      setError(null);
    } else {
      setError(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // refreshAgents() only sets state after `await` resolves: the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshAgents();
  }, [refreshAgents]);

  // The last grade for every tile, loaded a few at a time so the page stays quick.
  useEffect(() => {
    if (agents.length === 0) return;
    let cancelled = false;
    const queue = [...agents];
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setGradesLoading(true);
    async function worker() {
      for (;;) {
        const next = queue.shift();
        if (!next || cancelled) return;
        const res = await listRuns(next.id);
        if (cancelled) return;
        const run: RunSummary | null = res.ok ? lastRealRun(res.value.runs) : null;
        setGrades((g) => (g[next.id] === undefined ? { ...g, [next.id]: run } : g));
      }
    }
    void Promise.all([worker(), worker(), worker(), worker()]).then(() => {
      if (!cancelled) setGradesLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [agents]);

  const setGrade = useCallback((id: string, run: RunSummary | null) => {
    setGrades((g) => (g[id]?.id === run?.id ? g : { ...g, [id]: run }));
  }, []);

  const agent = agents.find((a) => a.id === agentId) ?? null;

  return (
    <Room id="evals">
      <RoomHeader
        lead="Pick an agent, set a few questions and see which ones it gets right. Do it before a change reaches anyone else."
        tour={{
          id: "evals",
          steps: [
            { target: "stage", title: "The exam in one picture", body: "The student is on the left, its questions are in the middle, the grade is on the right. Press Start and watch each question turn green or red." },
            { target: "questions", title: "What a good answer needs", body: "Each question says in plain words what the answer must contain. Add your own at the end of the list." },
            { target: "exam-tabs", title: "Two more things to try", body: "The attack test tries six known tricks on this agent. History keeps every grade, so you see if it gets better." },
          ],
        }}
      />

      {loading ? (
        <div aria-busy="true" className="mt-10 h-[430px] rounded-3xl bg-white/[0.04]" />
      ) : error ? (
        <div role="alert" className="mt-10 rounded-xl border border-hue-red/30 bg-hue-red/10 p-5">
          <p className="flex items-start gap-2 text-sm">
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
            {error}
          </p>
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            icon="refresh"
            onClick={() => {
              setLoading(true);
              void refreshAgents();
            }}
          >
            Try again
          </Button>
        </div>
      ) : !agent ? (
        <EmptyRoom
          className="mt-10"
          picture="evals"
          title="Nobody to examine yet"
          body="Build an agent first. Then come back and give it an exam."
          action={
            <Link href="/agents?new=1" className="text-sm text-[var(--accent-soft)] underline underline-offset-2">
              Build an agent
            </Link>
          }
        />
      ) : (
        <ExamBoard
          key={agent.id}
          agent={agent}
          agents={agents}
          grades={grades}
          gradesLoading={gradesLoading}
          tab={tab as EvalTab}
          onTab={setTab}
          onPick={(a) => {
            setAgentId(a.id);
            window.setTimeout(() => scrollToId("exam-stage", "nearest"), 60);
          }}
          onGradeChange={setGrade}
        />
      )}
    </Room>
  );
}
