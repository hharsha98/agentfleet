"use client";

import { Button, Segmented } from "@/components/kit";
import { RecordedTag } from "@/components/room";

import { plainDuration } from "./board-logic";
import type { useMissionReplay } from "./use-mission-hooks";

const SPEEDS = [
  { value: "1", label: "1x" },
  { value: "3", label: "3x" },
  { value: "6", label: "6x" },
];

/** Slim and always visible while a recording plays: pause, speed, and the way to run the same goal for real.
    On a phone it is two short lines, so the board below stays in view. */
export function RecordedBar({
  replay,
  busy,
  onRunLive,
}: {
  replay: ReturnType<typeof useMissionReplay>;
  busy: boolean;
  onRunLive: () => void;
}) {
  const real = plainDuration(replay.realDurationMs);
  return (
    <div
      role="region"
      aria-label="Recorded mission"
      className="sticky top-[68px] z-20 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-white/15 bg-[#14141b]/90 px-3 py-1.5 backdrop-blur"
    >
      <RecordedTag capturedAt={replay.capturedAt ?? undefined} durationMs={replay.realDurationMs ?? undefined} />
      <p className="min-w-0 flex-1 truncate text-[13px] leading-snug text-foreground/90 sm:hidden">
        {replay.finished ? "Finished" : real ? `Took ${real}` : "Not live"}
      </p>
      <p className="min-w-0 flex-1 basis-56 text-[14px] leading-snug text-foreground/90 max-sm:hidden">
        {replay.finished ? "The recording has finished. " : ""}
        {real ? `The real one took ${real}.` : "Nothing here is running right now."}
      </p>
      <div className="flex items-center gap-2 max-sm:w-full max-sm:justify-between max-sm:gap-1.5">
        {replay.finished ? (
          <Button size="sm" variant="secondary" icon="refresh" onClick={replay.restart}>
            <span className="max-sm:sr-only">Play again</span>
          </Button>
        ) : (
          <Button size="sm" variant="secondary" icon={replay.paused ? "play" : "pause"} onClick={() => replay.setPaused(!replay.paused)}>
            <span className="max-sm:sr-only">{replay.paused ? "Play" : "Pause"}</span>
          </Button>
        )}
        <Segmented
          ariaLabel="Playback speed"
          value={String(replay.speed)}
          onChange={(v) => replay.setSpeed(Number(v))}
          options={SPEEDS}
        />
        <Button size="sm" icon="zap" loading={busy} onClick={onRunLive}>
          Run it live
        </Button>
      </div>
    </div>
  );
}
