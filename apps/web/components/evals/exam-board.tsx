"use client";

// Everything below the header for ONE student. The page mounts it with
// key={agent.id}, so picking another agent starts clean.

import { useCallback, useEffect, useState } from "react";

import { useNow } from "@/components/dash/use-now";
import { Button } from "@/components/kit";
import { RoomSection, RoomTabPanel, RoomTabs } from "@/components/room";

import { AttackTest, useAttackTest } from "./attack-test";
import { ExamStage } from "./exam-stage";
import { History } from "./history";
import { lastRealRun, type EvalAgent } from "./logic";
import { Marking } from "./marking";
import { Questions } from "./questions";
import { ReportCard } from "./report-card";
import { StudentPicker, type GradeMap } from "./student-picker";
import { useExam } from "./use-exam";

export type EvalTab = "exam" | "attack" | "history";

export function scrollToId(id: string, block: ScrollLogicalPosition = "start") {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block });
}

/** Runs after React has drawn the change, so the target is really there. */
function later(run: () => void) {
  window.setTimeout(run, 60);
}

export function ExamBoard({
  agent,
  agents,
  grades,
  gradesLoading,
  tab,
  onTab,
  onPick,
  onGradeChange,
}: {
  agent: EvalAgent;
  agents: EvalAgent[];
  grades: GradeMap;
  gradesLoading: boolean;
  tab: EvalTab;
  onTab: (t: EvalTab) => void;
  onPick: (a: EvalAgent) => void;
  onGradeChange: (agentId: string, run: ReturnType<typeof lastRealRun>) => void;
}) {
  const exam = useExam(agent);
  const attack = useAttackTest(agent.id);
  const [picking, setPicking] = useState(false);
  const now = useNow(60_000);
  const name = agent.name.replace(/\s*\u2192\s*/g, " to ");

  const real = lastRealRun(exam.runs);
  const realId = real?.id ?? null;
  // Keep the picker's tile in step with what this agent has earned.
  useEffect(() => {
    onGradeChange(agent.id, real);
    // `real` is derived from realId; the tile only needs telling when the newest run changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realId, agent.id, onGradeChange]);

  const start = useCallback(() => {
    if (tab !== "exam") onTab("exam");
    if (exam.cases.length === 0) {
      later(() => scrollToId("exam-questions"));
      return;
    }
    setPicking(false);
    void exam.start();
    later(() => scrollToId("exam-stage", "nearest"));
  }, [exam, onTab, tab]);

  const matrix = exam.matrix;
  const report = matrix?.phase === "finished" ? exam.report : null;

  return (
    <div className="mt-10">
      <div data-tour="exam-tabs">
        <RoomTabs
          ariaLabel="Exam room"
          value={tab}
          onChange={(id) => onTab(id as EvalTab)}
          tabs={[
            { id: "exam", label: "The exam", icon: "list-checks" },
            { id: "attack", label: "Attack test", icon: "shield" },
            { id: "history", label: "History", icon: "history", count: exam.runs.filter((r) => r.total > 0).length || undefined },
          ]}
        />
      </div>

      <RoomTabPanel id="exam" active={tab === "exam"}>
        <div id="exam-stage" className="scroll-mb-6 scroll-mt-24" data-tour="stage">
          <ExamStage
            agent={agent}
            cases={exam.cases}
            casesLoading={exam.casesLoading}
            matrix={matrix}
            last={real}
            now={now}
            picking={picking}
            onStudent={() => {
              if (exam.running) return;
              if (!picking) later(() => scrollToId("exam-pick", "nearest"));
              setPicking(!picking);
            }}
            onQuestion={(i) => scrollToId(document.getElementById(`answer-${i + 1}`) ? `answer-${i + 1}` : `question-${i + 1}`, "center")}
            onGrade={() => (matrix && matrix.phase !== "error" ? scrollToId("exam-report", "center") : onTab("history"))}
            onStart={start}
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="secondary"
            icon="bot"
            aria-expanded={picking}
            disabled={exam.running}
            onClick={() => {
              if (!picking) later(() => scrollToId("exam-pick", "nearest"));
              setPicking(!picking);
            }}
          >
            {picking ? "Close the list" : "Change the student"}
          </Button>
          <p className="basis-full text-[13px] text-muted sm:basis-auto">Every agent can take an exam, also the ones you built yourself.</p>
        </div>

        {picking ? (
          <section id="exam-pick" className="scroll-mb-6 scroll-mt-24">
            <RoomSection className="mt-8! sm:mt-8!" title="Who takes the exam?" hint="Under each name is the grade of its last exam.">
              <StudentPicker
                agents={agents}
                value={agent.id}
                grades={grades}
                gradesLoading={gradesLoading}
                now={now}
                onPick={(a) => {
                  setPicking(false);
                  onPick(a);
                }}
              />
            </RoomSection>
          </section>
        ) : null}

        {matrix ? (
          <section id="exam-report" className="mt-8 scroll-mt-24">
            {report ? (
              <ReportCard
                agent={agent}
                matrix={matrix}
                report={report}
                onAttack={() => onTab("attack")}
                onClose={exam.closeReport}
              />
            ) : null}
            <Marking matrix={matrix} report={exam.report} />
          </section>
        ) : null}

        <section id="exam-questions" className="scroll-mt-24" data-tour="questions">
          <RoomSection title="The questions" hint="Under each one is what a good answer must or must not contain.">
            <Questions
              cases={exam.cases}
              loading={exam.casesLoading}
              error={exam.casesError}
              running={exam.running}
              onRetry={() => void exam.reloadCases()}
              onAdd={exam.addCase}
              onRemove={exam.removeCase}
            />
          </RoomSection>
        </section>
      </RoomTabPanel>

      <RoomTabPanel id="attack" active={tab === "attack"}>
        <AttackTest agentName={name} state={attack.state} onStart={() => void attack.start()} />
      </RoomTabPanel>

      <RoomTabPanel id="history" active={tab === "history"}>
        <History
          runs={exam.runs}
          loading={exam.runsLoading}
          error={exam.runsError}
          opening={exam.opening}
          agentName={name}
          onRetry={() => void exam.reloadRuns()}
          onStart={start}
          onOpen={(run) => {
            onTab("exam");
            void exam.openRun(run).then(() => later(() => scrollToId("exam-stage")));
          }}
        />
      </RoomTabPanel>
    </div>
  );
}
