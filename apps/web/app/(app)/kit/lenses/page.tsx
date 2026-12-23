"use client";

// Private gallery while the lenses are built: every bench and lens on its own,
// with made-up sample answers. Not linked from the navigation.

import { useState } from "react";

import { Chip, Segmented } from "@/components/kit";
import { extractYoutubeVideos } from "@/components/results/youtube";
import { composePlanRequest } from "@/components/lenses/plan/plan";
import { composeReviewRequest, SAMPLES } from "@/components/lenses/review/findings";
import { ARCHITECT_ANSWER, FACT_ANSWER, RESEARCH_ANSWER, RESEARCH_SOURCES, REVIEW_ANSWER, WRITER_ANSWER, NOTES_ANSWER, PLAN_ANSWER, VIDEO_ANSWER, dataRun, fixtureRun } from "@/components/lenses/fixtures";
import { lensFor } from "@/components/lenses/registry";
import { Room, RoomPanel } from "@/components/room";
import type { RunState } from "@/components/studio/use-studio-run";

const AGENTS = [
  { value: "system-architect", label: "System Architect" },
  { value: "data-analyst", label: "Data Analyst" },
  { value: "youtube-research", label: "YouTube Research" },
  { value: "fact-checker", label: "Fact Checker" },
  { value: "code-reviewer", label: "Code Reviewer" },
  { value: "deep-research", label: "Research" },
  { value: "outreach", label: "Writers" },
  { value: "meeting-notes", label: "Meeting Notes" },
  { value: "orchestrator", label: "Orchestrator" },
];

const FIXTURES: Record<string, string> = {
  "system-architect": ARCHITECT_ANSWER,
  "youtube-research": VIDEO_ANSWER,
  "fact-checker": FACT_ANSWER,
  "code-reviewer": REVIEW_ANSWER,
  "deep-research": RESEARCH_ANSWER,
  outreach: WRITER_ANSWER,
  "meeting-notes": NOTES_ANSWER,
  orchestrator: PLAN_ANSWER,
};

export default function LensGallery() {
  const [slug, setSlug] = useState("system-architect");
  const [sent, setSent] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const [showLens, setShowLens] = useState(true);
  const [width, setWidth] = useState("full");
  const lens = lensFor(slug);
  const run: RunState = slug === "data-analyst" ? dataRun() : fixtureRun(FIXTURES[slug] ?? "", slug === "code-reviewer" ? composeReviewRequest(SAMPLES[0].code, ["Bugs"], "Python") : slug === "orchestrator" ? composePlanRequest("Launch a small online shop for handmade candles", 5) : (sent ?? "Sample request"));
  const data = { sources: slug === "deep-research" ? RESEARCH_SOURCES : [], plainSources: [], videos: slug === "youtube-research" ? extractYoutubeVideos(run.answer) : [], link: {} } as never;

  return (
    <Room id="agents">
      <h1 className="font-display text-4xl text-foreground">Lenses, benches and results</h1>
      <p className="mt-2 max-w-xl text-sm text-muted">Private gallery. Made-up sample answers only.</p>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Agent">
          {AGENTS.map((a) => (
            <Chip key={a.value} selected={slug === a.value} onClick={() => setSlug(a.value)}>
              {a.label}
            </Chip>
          ))}
        </div>
        <Segmented
          options={[
            { value: "lens", label: "Result" },
            { value: "bench", label: "Bench only" },
          ]}
          value={showLens ? "lens" : "bench"}
          onChange={(v) => setShowLens(v === "lens")}
          ariaLabel="Part"
        />
        <Segmented
          options={[
            { value: "full", label: "Full width" },
            { value: "730", label: "730" },
            { value: "560", label: "560" },
            { value: "340", label: "340" },
          ]}
          value={width}
          onChange={setWidth}
          ariaLabel="Result width"
        />
      </div>

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <RoomPanel title={lens.benchLabel ?? "Bench"} hint={lens.benchHint}>
          {lens.Bench ? <lens.Bench busy={false} onRun={setSent} /> : <p className="text-sm text-muted">No bench.</p>}
        </RoomPanel>
        {showLens ? (
          <div className="min-w-0 space-y-4" style={width === "full" ? undefined : { maxWidth: Number(width) }}>
            {sent ? (
              <RoomPanel title="Request sent">
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap font-mono text-[12.5px] text-muted">{sent}</pre>
              </RoomPanel>
            ) : null}
            {lens.Lens ? <lens.Lens run={run} data={data} busy={false} onAsk={setAsked} /> : <p className="text-sm text-muted">No lens.</p>}
            {asked ? (
              <p role="status" className="rounded-xl border border-hairline bg-[#14141b] p-3 text-sm text-foreground">
                Follow-up sent: {asked}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Room>
  );
}
