"use client";

// The videos as a small cinema: one big player on top, the rest in a grid
// below. The picture is only a thumbnail until it is clicked; then the real
// player loads from youtube-nocookie.com. Sorting, the "under 10 minutes"
// filter and each video's reason all come from the real answer text.

import { useMemo, useState } from "react";

import { Button, Chip, Segmented } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import type { YoutubeVideo } from "@/components/results/youtube";

import type { LensProps } from "../types";
import { reasonFor, sortVideos, underTenMinutes, type VideoSort } from "./video-logic";

function Thumb({ video, className = "" }: { video: YoutubeVideo; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className={`relative block aspect-video w-full overflow-hidden bg-[#1a1a22] ${className}`}>
      {broken ? (
        <span className="flex h-full w-full items-center justify-center text-muted">
          <Icon name="video" className="h-8 w-8" />
        </span>
      ) : (
        // A plain <img>: the picture comes straight from YouTube's image server.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={video.thumb}
          width={480}
          height={360}
          loading="lazy"
          decoding="async"
          alt=""
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      )}
      {video.length ? (
        <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-xs tabular-nums text-white">
          {video.length}
        </span>
      ) : null}
    </span>
  );
}

function BigPlayer({ video, reason, onAsk, busy }: { video: YoutubeVideo; reason?: string; onAsk: (t: string) => void; busy: boolean }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="overflow-hidden rounded-2xl border border-hairline bg-[#14141b]">
      <div className="relative aspect-video w-full bg-black">
        {playing ? (
          <iframe
            title={video.title}
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Play ${video.title}`}
            className="kit-focus group absolute inset-0 block"
          >
            <Thumb video={video} className="!aspect-auto h-full" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/10">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-[#0c0c12] shadow-lg transition-transform duration-200 group-hover:scale-105">
                <Icon name="play" className="ml-0.5 h-7 w-7" />
              </span>
            </span>
          </button>
        )}
      </div>
      <div className="space-y-3 p-4 sm:p-5">
        <div>
          <h3 className="font-display text-2xl leading-snug text-foreground">{video.title}</h3>
          <p className="mt-1 text-sm text-muted">
            {[video.channel, video.length, video.views].filter(Boolean).join(", ") || "Details were not in the answer"}
          </p>
        </div>
        {reason ? <p className="max-w-[70ch] text-[15px] leading-relaxed text-foreground">{reason}</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon="chat"
            disabled={busy}
            onClick={() => onAsk(`Tell me more about the video "${video.title}" (${video.url}). What does it teach, and who is it best for?`)}
          >
            Ask about this video
          </Button>
          <a
            href={video.url}
            target="_blank"
            rel="noopener noreferrer"
            className="kit-t kit-focus inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-[13px] text-muted hover:text-foreground sm:h-8"
          >
            Open on YouTube
            <Icon name="external-link" className="h-3.5 w-3.5" />
          </a>
          <span className="text-[12px] text-muted">{playing ? "Plays from YouTube" : "The player loads from YouTube when you press play."}</span>
        </div>
      </div>
    </div>
  );
}

export function VideoLens({ run, data, busy, onAsk }: LensProps) {
  const [sort, setSort] = useState<VideoSort>("relevance");
  const [short, setShort] = useState(false);
  const [pick, setPick] = useState<string | null>(null);

  const shown = useMemo(() => {
    const base = short ? underTenMinutes(data.videos) : data.videos;
    return sortVideos(base, sort);
  }, [data.videos, sort, short]);

  if (data.videos.length === 0) return null;
  const current = shown.find((v) => v.id === pick) ?? shown[0];

  return (
    <section className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl text-foreground">
          {data.videos.length} {data.videos.length === 1 ? "video" : "videos"} found
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            ariaLabel="Sort the videos"
            value={sort}
            onChange={(v) => setSort(v as VideoSort)}
            options={[
              { value: "relevance", label: "Best match" },
              { value: "shortest", label: "Shortest" },
              { value: "views", label: "Most viewed" },
            ]}
          />
          <Chip selected={short} onClick={() => setShort((s) => !s)}>
            Under 10 minutes
          </Chip>
        </div>
      </div>

      {current ? (
        <>
          <BigPlayer key={current.id} video={current} reason={reasonFor(run.answer, current)} onAsk={onAsk} busy={busy} />
          {shown.length > 1 ? (
            <ul className="grid grid-cols-2 gap-3 @xl:grid-cols-3 @3xl:grid-cols-4">
              {shown.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    aria-pressed={v.id === current.id}
                    onClick={() => setPick(v.id)}
                    className={`kit-t kit-focus kit-press block h-full w-full overflow-hidden rounded-xl border bg-[#14141b] text-left ${
                      v.id === current.id ? "border-[color-mix(in_oklab,var(--room)_70%,white)]" : "border-hairline hover:border-white/25"
                    }`}
                  >
                    <Thumb video={v} />
                    <span className="block p-2.5">
                      <span className="line-clamp-2 text-[13px] font-medium leading-snug text-foreground">{v.title}</span>
                      {v.channel ? <span className="mt-0.5 block truncate text-[12px] text-muted">{v.channel}</span> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="rounded-xl border border-hairline bg-[#14141b] p-4 text-sm text-muted">
          No video is under 10 minutes. Switch the filter off to see them all.
        </p>
      )}
    </section>
  );
}
