// Which agent has which bench and lens. Agents without an entry use the
// studio's own forms and the plain answer. Every part loads lazily with
// next/dynamic, so an agent's page only downloads its own code.

import dynamic from "next/dynamic";

import { lastQuery, lastTable } from "./analyst/chart-data";
import { listsInCards } from "./architect/answer-parts";
import { parseVerdict } from "./fact/verdict";
import { parseCrm, parseNotes } from "./meeting/notes";
import { parsePlan } from "./plan/plan";
import { parseReview } from "./review/findings";
import type { AgentLens, BenchProps } from "./types";
import { paperPage } from "./writer/writer-logic";

const ArchitectBench = dynamic(() => import("./architect/architect-bench").then((m) => m.ArchitectBench), { ssr: false });
const ArchitectLens = dynamic(() => import("./architect/architect-lens").then((m) => m.ArchitectLens), { ssr: false });

const DataBench = dynamic(() => import("./analyst/data-bench").then((m) => m.DataBench), { ssr: false });
const DataLens = dynamic(() => import("./analyst/data-lens").then((m) => m.DataLens), { ssr: false });

const VideoBench = dynamic(() => import("./youtube/video-bench").then((m) => m.VideoBench), { ssr: false });
const VideoLens = dynamic(() => import("./youtube/video-lens").then((m) => m.VideoLens), { ssr: false });

const FactBench = dynamic(() => import("./fact/fact-bench").then((m) => m.FactBench), { ssr: false });
const FactLens = dynamic(() => import("./fact/fact-lens").then((m) => m.FactLens), { ssr: false });

const ReviewBench = dynamic(() => import("./review/review-bench").then((m) => m.ReviewBench), { ssr: false });
const ReviewLens = dynamic(() => import("./review/review-lens").then((m) => m.ReviewLens), { ssr: false });

const ResearchBench = dynamic(() => import("./research/research-bench").then((m) => m.ResearchBench), { ssr: false });
const EvidenceLens = dynamic(() => import("./research/evidence-lens").then((m) => m.EvidenceLens), { ssr: false });
const RESEARCH_AGENTS = ["deep-research", "market-intelligence", "clinical-research", "patent-scout", "competitor-monitor", "web-navigator"];

const WriterBench = dynamic(() => import("./writer/writer-bench").then((m) => m.WriterBench), { ssr: false });
const PaperLens = dynamic(() => import("./writer/paper-lens").then((m) => m.PaperLens), { ssr: false });

const MeetingBench = dynamic(() => import("./meeting/meeting-bench").then((m) => m.MeetingBench), { ssr: false });
const NotesLens = dynamic(() => import("./meeting/notes-lens").then((m) => m.NotesLens), { ssr: false });
const PlanBench = dynamic(() => import("./plan/plan-bench").then((m) => m.PlanBench), { ssr: false });
const PlanLens = dynamic(() => import("./plan/plan-lens").then((m) => m.PlanLens), { ssr: false });

const LENSES: Record<string, AgentLens> = {
  "system-architect": {
    Bench: ArchitectBench,
    benchLabel: "Blueprint table",
    benchHint: "Tap blocks to build your system. The links draw themselves. Try it, break it, then ask for the full plan.",
    benchOwnStage: true,
    Lens: ArchitectLens,
    coversAnswer: () => false,
    shows: (run) => ({ diagrams: 2, lists: listsInCards(run.answer) }),
  },
  "youtube-research": {
    Bench: VideoBench,
    benchLabel: "Pick your videos",
    benchHint: "Choose a topic, your level and how long they should be.",
    Lens: VideoLens,
    coversAnswer: () => false,
  },
  "fact-checker": {
    Bench: FactBench,
    benchLabel: "Claim desk",
    Lens: FactLens,
    coversAnswer: (run) => parseVerdict(run.answer) !== null,
  },
  "code-reviewer": {
    Bench: ReviewBench,
    benchLabel: "Code desk",
    Lens: ReviewLens,
    coversAnswer: (run) => parseReview(run.answer).findings.length > 0,
  },
  "meeting-notes": {
    Bench: MeetingBench,
    benchLabel: "Meeting desk",
    Lens: NotesLens,
    coversAnswer: (run) => parseNotes(run.answer) !== null || parseCrm(run.answer) !== null,
  },
  orchestrator: {
    Bench: PlanBench,
    benchLabel: "Plan desk",
    benchHint: "Say your goal and how big the team should be.",
    Lens: PlanLens,
    coversAnswer: (run) => parsePlan(run.answer).length >= 2,
  },
  ...Object.fromEntries(
    ["creative-writer", "outreach"].map((slug) => [
      slug,
      {
        Bench: function Bench(props: BenchProps) {
          return <WriterBench slug={slug} {...props} />;
        },
        benchLabel: "Writing desk",
        benchHint: "Pick a format, set the tone, say what it is about.",
        Lens: PaperLens,
        // The page is the complete text, so it is not printed twice.
        coversAnswer: (run) => (paperPage(run.answer) ? "whole" : false),
      } satisfies AgentLens,
    ]),
  ),
  // The resume builder keeps the studio's own upload form; only the page is new.
  "resume-builder": { Lens: PaperLens, coversAnswer: (run) => (paperPage(run.answer) ? "whole" : false) },
  ...Object.fromEntries(
    RESEARCH_AGENTS.map((slug) => [
      slug,
      {
        Bench: function Bench(props: BenchProps) {
          return <ResearchBench slug={slug} {...props} />;
        },
        benchLabel: "Research brief",
        benchHint: "Say what you want to find out and what it should end in.",
        Lens: EvidenceLens,
        coversAnswer: () => false,
        shows: () => ({ sources: true }),
      } satisfies AgentLens,
    ]),
  ),
  ...Object.fromEntries(
    ["data-analyst", "sql-analytics"].map((slug) => [
      slug,
      {
        Bench: DataBench,
        benchLabel: "Ask the data",
        benchHint: "Peek into the tables, then build your question from words.",
        Lens: DataLens,
        coversAnswer: () => false,
        shows: (run) => ({ charts: Boolean(lastTable(run.steps)), queries: Boolean(lastQuery(run.steps)) }),
      } satisfies AgentLens,
    ]),
  ),
};

export function lensFor(slug: string): AgentLens {
  return Object.hasOwn(LENSES, slug) ? LENSES[slug] : {};
}
