"use client";

// The answer part of a result, shared by Chat and Studio: video cards (when
// the answer lists YouTube links), the answer text, and source cards. All of
// it is derived from the real stream, nothing is made up.

import { useId, useMemo, useState, type ReactNode } from "react";

import { MessageMarkdown } from "@/components/message-markdown";
import { extractSources, type Source } from "@/components/studio/tool-meta";
import type { Step } from "@/components/studio/use-studio-run";
import { parseMessageParts, type Artifact } from "@/lib/artifacts";

import { SourceCards } from "./source-cards";
import { urlKey } from "./source-match";
import { useLinkedHighlight, type LinkedHighlight } from "./use-linked-highlight";
import { YoutubeCards } from "./youtube-cards";
import { extractYoutubeVideos, type YoutubeVideo } from "./youtube";

function ChartGlyph() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M3 12h4l2-6 4 12 2-8 2 2h4" />
    </svg>
  );
}

const ARTIFACT_ICON: Record<Artifact["type"], ReactNode> = {
  code: "{ }",
  markdown: "M↓",
  chart: <ChartGlyph />,
};

export type ResultData = {
  /** Every link found (used for counts and for matching to steps). */
  sources: Source[];
  /** Links that are not already shown as a video card. */
  plainSources: Source[];
  videos: YoutubeVideo[];
  link: LinkedHighlight;
};

/** Sources, video cards and the source-to-step link state for one run. */
export function useResultData(steps: Step[], answer: string, running: boolean): ResultData {
  const previews = useMemo(() => steps.map((s) => s.preview ?? "").filter(Boolean), [steps]);
  const sources = useMemo(() => extractSources(previews, answer), [previews, answer]);
  // Video cards wait until the run is over, so half-written links never flicker.
  const videos = useMemo(
    () => (running ? [] : extractYoutubeVideos(answer, previews)),
    [running, answer, previews],
  );
  const plainSources = useMemo(() => {
    const keys = new Set(videos.map((v) => urlKey(v.url)));
    return sources.filter((s) => !keys.has(urlKey(s.url)));
  }, [sources, videos]);
  const link = useLinkedHighlight(
    steps,
    sources.map((s) => s.url),
  );
  return { sources, plainSources, videos, link };
}

function AnswerText({
  answer,
  onOpenArtifact,
}: {
  answer: string;
  onOpenArtifact?: (a: Artifact) => void;
}) {
  if (!onOpenArtifact) return <MessageMarkdown text={answer} />;
  return (
    <>
      {parseMessageParts(answer).map((part, k) =>
        part.kind === "text" ? (
          <MessageMarkdown key={k} text={part.value} />
        ) : (
          <button
            key={k}
            type="button"
            onClick={() => onOpenArtifact(part.artifact)}
            className="kit-t kit-focus mx-1 my-1 inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-full border border-hairline px-2.5 py-0.5 align-middle text-xs text-muted hover:border-accent hover:text-foreground"
          >
            <span className="flex items-center">{ARTIFACT_ICON[part.artifact.type]}</span>
            <span className="font-mono">{part.artifact.lang}</span>
            <span className="text-accent">open</span>
          </button>
        ),
      )}
    </>
  );
}

export function AnswerView({
  answer,
  running,
  data,
  onOpenArtifact,
}: {
  answer: string;
  running: boolean;
  data: ResultData;
  onOpenArtifact?: (a: Artifact) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const fullId = useId();
  const hasVideos = !running && data.videos.length > 0;
  const textVisible = !hasVideos || showFull;

  return (
    <div className="space-y-4">
      {hasVideos ? <YoutubeCards videos={data.videos} link={data.link} /> : null}

      {answer ? (
        <div>
          {hasVideos ? (
            <button
              type="button"
              aria-expanded={showFull}
              aria-controls={fullId}
              onClick={() => setShowFull((v) => !v)}
              className="kit-t kit-focus min-h-10 rounded-lg px-2 text-sm text-[var(--accent-soft)] hover:text-foreground"
            >
              {showFull ? "Hide full answer" : "Show full answer"}
            </button>
          ) : null}
          <div id={fullId} hidden={!textVisible} className="text-sm leading-relaxed">
            <AnswerText answer={answer} onOpenArtifact={onOpenArtifact} />
          </div>
        </div>
      ) : null}

      <SourceCards sources={data.plainSources} link={data.link} />
    </div>
  );
}
