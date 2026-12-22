"use client";

// The exam as one picture: the student on the left, a tile per question, the
// grade on the right. While an exam runs the picture shows exactly that: the
// question being answered glows, marked ones turn green or red, and the ring
// fills with the real share of passed answers.

import { shortTitle } from "@/components/agents/agent-copy";
import { Button } from "@/components/kit";
import { Ring, Stage, type StageLink, type StageNode, type StageState } from "@/components/room";

import { gradeText, lastGradeAgo, questionSpots, STAGE_TILES, verdictFor } from "./exam-logic";
import { countFinished, countPassed, type EvalAgent, type EvalCase, type MatrixState, type RowStatus, type RunSummary } from "./logic";

type Item = { input: string; status: RowStatus };

const LOOK: Record<RowStatus, { state: StageState; hue: "blue" | "green" | "red"; after: string }> = {
  queued: { state: "idle", hue: "blue", after: "" },
  running: { state: "active", hue: "blue", after: " Being answered right now." },
  passed: { state: "done", hue: "green", after: " Passed." },
  failed: { state: "failed", hue: "red", after: " Failed. Press to see why." },
};

const TONE_HUE = { good: "green", mixed: "amber", bad: "red" } as const;

/** One look for the tile that stands for every question beyond the ones drawn. */
function restStatus(items: Item[]): RowStatus {
  if (items.some((i) => i.status === "running")) return "running";
  if (items.some((i) => i.status === "failed")) return "failed";
  return items.every((i) => i.status === "passed") ? "passed" : "queued";
}

export function ExamStage({
  agent,
  cases,
  casesLoading,
  matrix,
  last,
  now,
  picking,
  onStudent,
  onQuestion,
  onGrade,
  onStart,
}: {
  agent: EvalAgent;
  cases: EvalCase[];
  casesLoading: boolean;
  matrix: MatrixState | null;
  /** The newest finished exam, shown until a new one starts. */
  last: RunSummary | null;
  now: Date;
  picking: boolean;
  onStudent: () => void;
  onQuestion: (index: number) => void;
  onGrade: () => void;
  onStart: () => void;
}) {
  const name = shortTitle(agent.name.replace(/\s*\u2192\s*/g, " to "), 40);
  const stopped = matrix?.phase === "error";
  const finished = matrix?.phase === "finished";
  const running = matrix !== null && !stopped && !finished;

  const items: Item[] = matrix
    ? matrix.rows.map((r) => ({ input: r.input, status: stopped && r.status === "running" ? "queued" : r.status }))
    : cases.map((c) => ({ input: c.input, status: "queued" }));
  const drawn = items.length > STAGE_TILES ? items.slice(0, STAGE_TILES - 1) : items;
  const rest = items.slice(drawn.length);
  const spots = questionSpots(items.length);
  const size = spots.length > 4 ? "sm" : "md";

  const total = matrix ? Math.max(matrix.total, matrix.rows.length) : items.length;
  const passed = matrix ? countPassed(matrix.rows) : (last?.passed ?? 0);
  const marked = matrix ? countFinished(matrix.rows) : 0;
  const outOf = matrix ? total : (last?.total ?? 0);
  const verdict = verdictFor(passed, outOf);
  const answering = items.findIndex((i) => i.status === "running");

  const nodes: StageNode[] = [
    {
      id: "student",
      label: name,
      agentSlug: agent.slug,
      x: 15,
      y: 44,
      size: "lg",
      state: running ? "active" : "idle",
      caption: running ? `${name} is answering.` : `${name} takes this exam. Press to choose another agent.`,
    },
    ...drawn.map((item, i): StageNode => {
      const look = LOOK[item.status];
      return {
        id: `q${i}`,
        label: `Question ${i + 1}`,
        glyph: String(i + 1),
        quiet: true,
        hue: look.hue,
        size,
        ...spots[i],
        state: look.state,
        caption: `Question ${i + 1}: ${shortTitle(item.input, 96)}${look.after}`,
      };
    }),
    ...(rest.length > 0
      ? [
          {
            id: `q${drawn.length}`,
            label: `${rest.length} more questions`,
            glyph: `+${rest.length}`,
            quiet: true,
            hue: LOOK[restStatus(rest)].hue,
            size,
            ...spots[drawn.length],
            state: LOOK[restStatus(rest)].state,
            caption: `${rest.length} more questions. All of them are listed below.`,
          } satisfies StageNode,
        ]
      : []),
    {
      id: "grade",
      label: "The grade",
      icon: "scale",
      quiet: true,
      x: 79,
      y: 34,
      size: "lg",
      caption: finished
        ? "The share of questions it passed. Press to read the report."
        : stopped
          ? "An exam that stops early gets no grade. Press to see the earlier ones."
          : last
            ? "The grade of the last exam. Press to see all of them."
            : "The share of questions it passes will show here.",
    },
  ];

  const links: StageLink[] = nodes
    .filter((n) => n.id.startsWith("q"))
    .flatMap((n): StageLink[] => [
      { from: "student", to: n.id, state: n.state === "active" ? "active" : n.state === "idle" ? "idle" : "done" },
      // Only a passed answer adds to the grade, so only that line lights up.
      { from: n.id, to: "grade", state: n.state === "done" ? "done" : "idle" },
    ]);

  const headline = running
    ? `${marked} of ${total} marked`
    : finished
      ? `${gradeText(passed, total)} passed`
      : stopped
        ? "It stopped early"
        : last
          ? `Last time ${gradeText(last.passed, last.total)}`
          : "No grade yet";
  const note = running
    ? answering >= 0
      ? `Answering question ${answering + 1}`
      : "Handing out the questions"
    : finished
      ? verdict.word
      : stopped
        ? `${marked} of ${total} marked, so there is no grade.`
        : items.length === 0 && !casesLoading
          ? "Add a question first."
          : last
            ? lastGradeAgo(last, now)
            : "Start it and watch.";

  const caption = running
    ? answering >= 0
      ? `Question ${answering + 1}: ${shortTitle(items[answering].input, 96)}`
      : "Each tile turns green or red the moment its answer is marked."
    : finished
      ? "Point at a question to read it. What the agent said is just below."
      : stopped
        ? (matrix?.message ?? "The connection ended before all questions were marked. Nothing is lost, run it again.")
        : items.length === 0
          ? "Pick a student, give it questions, and see its grade."
          : `${name} gets ${items.length === 1 ? "one question" : `${items.length} questions`}. Each answer is checked the moment it arrives.`;

  return (
    <Stage
      nodes={nodes}
      links={links}
      ariaLabel="The exam: the student, its questions and the grade"
      caption={caption}
      height="clamp(390px, 30vw, 430px)"
      selectedId={picking ? "student" : null}
      onSelect={(id) => {
        if (id === "student") onStudent();
        else if (id === "grade") onGrade();
        else onQuestion(Number(id.slice(1)));
      }}
    >
      <div className="pointer-events-none absolute left-[79%] top-[34%] z-[3] rounded-full bg-[#0c0c12] shadow-[0_0_70px_-18px_var(--room)] [transform:translate(-50%,-50%)_scale(0.68)] sm:[transform:translate(-50%,-50%)]">
        <Ring
          bare
          // Stopped halfway is not the same as zero: no share is shown.
          value={stopped ? null : outOf > 0 ? (passed / outOf) * 100 : matrix ? 0 : null}
          center={stopped ? <span className="font-display text-[23px] leading-none text-muted">Stopped</span> : undefined}
          size={138}
          label="The grade"
          hue={running || stopped || outOf === 0 ? undefined : TONE_HUE[verdict.tone]}
        />
      </div>
      <div className="absolute left-[79%] top-[calc(34%+54px)] z-[3] w-[142px] text-center [transform:translateX(-50%)] sm:top-[calc(34%+82px)] sm:w-[280px]">
        <p className="font-display text-balance text-[21px] leading-tight text-foreground sm:text-[30px]" aria-live="polite">
          {headline}
        </p>
        <p className="mt-1 text-[13px] leading-snug text-muted">{note}</p>
        {stopped ? (
          <p role="alert" className="sr-only">
            {caption}
          </p>
        ) : null}
        {running ? null : (
          <Button
            className="mt-3 sm:mt-4"
            size="lg"
            variant={finished ? "secondary" : "primary"}
            icon={finished || stopped ? "refresh" : "play"}
            aria-label={finished || stopped ? "Run the exam again" : "Start the exam"}
            disabled={items.length === 0 || casesLoading}
            onClick={onStart}
          >
            <span className="sm:hidden">{finished || stopped ? "Again" : "Start"}</span>
            <span className="hidden sm:inline">{finished || stopped ? "Run it again" : "Start the exam"}</span>
          </Button>
        )}
      </div>
    </Stage>
  );
}
