"use client";

// The answer part of a result, shared by Chat and Studio: video cards (when
// the answer lists YouTube links), the answer text, and source cards. All of
// it is derived from the real stream, nothing is made up.

import { useId, useMemo, useState } from "react";

import { MessageMarkdown } from "@/components/message-markdown";
import { extractSources, sourcesFromData, type Source } from "@/components/studio/tool-meta";
import type { Step } from "@/components/studio/use-studio-run";

import { ChartBlock, MermaidBlock, OnItsWay } from "./doc-blocks";
import { FileCard } from "./file-card";
import { messageParts, type MessageFile } from "./message-parts";
import { SourceCards } from "./source-cards";
import { withoutSourceList } from "./source-list";
import { urlKey, urlKeysIn } from "./source-match";
import { useLinkedHighlight, type LinkedHighlight } from "./use-linked-highlight";
import { YoutubeCards } from "./youtube-cards";
import { extractYoutubeVideos, type YoutubeVideo } from "./youtube";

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
  const known = useMemo(() => sourcesFromData(steps.map((s) => s.data)), [steps]);
  const sources = useMemo(() => extractSources(previews, answer, known), [previews, answer, known]);
  // Video cards wait until the run is over, so half-written links never flicker.
  const videos = useMemo(
    () => (running ? [] : extractYoutubeVideos(answer, previews, steps.map((s) => s.data))),
    [running, answer, previews, steps],
  );
  const plainSources = useMemo(() => {
    if (videos.length === 0) return sources;
    // Beside video cards only links the answer names are sources. The rest came out of video descriptions.
    const cards = new Set(videos.map((v) => urlKey(v.url)));
    const named = urlKeysIn(answer);
    return sources.filter((s) => !cards.has(urlKey(s.url)) && named.has(urlKey(s.url)));
  }, [sources, videos, answer]);
  const link = useLinkedHighlight(
    steps,
    sources.map((s) => s.url),
  );
  return { sources, plainSources, videos, link };
}

/** The answer from top to bottom: text, drawings, charts and files, each in its place. */
function AnswerText({ answer, running, onOpenFile }: { answer: string; running: boolean; onOpenFile: (f: MessageFile) => void }) {
  return (
    <>
      {messageParts(answer).map((part, k) => {
        if (part.kind === "text") return <MessageMarkdown key={k} text={part.text} />;
        if (part.kind === "file") {
          return <FileCard key={k} file={part.file} writing={running && !part.closed} onOpen={() => onOpenFile(part.file)} />;
        }
        if (part.closed) return part.kind === "chart" ? <ChartBlock key={k} source={part.source} /> : <MermaidBlock key={k} source={part.source} />;
        if (running) return <OnItsWay key={k} what={part.kind} lines={part.source ? part.source.split("\n").length : 0} />;
        // Stopped halfway: half a drawing cannot be drawn, so its code stays.
        const file: MessageFile = { kind: "code", lang: part.kind === "chart" ? "vega-lite" : "mermaid", source: part.source };
        return <FileCard key={k} file={file} onOpen={() => onOpenFile(file)} />;
      })}
    </>
  );
}

export function AnswerView({
  answer,
  running,
  data,
  onOpenFile,
}: {
  answer: string;
  running: boolean;
  data: ResultData;
  onOpenFile: (f: MessageFile) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const fullId = useId();
  const hasVideos = !running && data.videos.length > 0;
  const textVisible = !hasVideos || showFull;
  // The sources stand below as cards, so the closing list of links is not repeated.
  const text = running ? answer : withoutSourceList(answer, data.plainSources.map((s) => s.url));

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
            <AnswerText answer={text} running={running} onOpenFile={onOpenFile} />
          </div>
        </div>
      ) : null}

      <SourceCards sources={data.plainSources} link={data.link} />
    </div>
  );
}
