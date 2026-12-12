"use client";

// Video cards for YouTube links in an answer. The thumbnail is the real one
// from YouTube's image server; everything else comes from the answer text.

import { useState } from "react";

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import type { LinkedHighlight } from "./use-linked-highlight";
import type { YoutubeVideo } from "./youtube";

function VideoCard({ video, link }: { video: YoutubeVideo; link: LinkedHighlight }) {
  const [broken, setBroken] = useState(false);
  const active = link.sourceActive(video.url);
  const meta = [video.channel, video.views].filter(Boolean);
  return (
    <a
      href={video.url}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={() => link.hoverSource(video.url)}
      onMouseLeave={() => link.hoverSource(null)}
      onFocus={() => link.hoverSource(video.url)}
      onBlur={() => link.hoverSource(null)}
      className={cx(
        "kit-t kit-focus kit-press block h-full overflow-hidden rounded-xl border bg-surface-1",
        active ? "border-accent" : "border-hairline hover:border-white/20",
      )}
    >
      <span className="relative block aspect-video w-full overflow-hidden bg-surface-2">
        {broken ? (
          <span className="flex h-full w-full items-center justify-center text-muted">
            <Icon name="play" className="h-8 w-8" />
          </span>
        ) : (
          // A plain <img>: the thumbnail comes straight from YouTube's image
          // server and next/image would route it through our own server.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={video.thumb}
            width={480}
            height={360}
            loading="lazy"
            decoding="async"
            alt={`Thumbnail of the video: ${video.title}`}
            onError={() => setBroken(true)}
            className="h-full w-full object-cover"
          />
        )}
        {video.length ? (
          <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-white">
            {video.length}
          </span>
        ) : null}
      </span>
      <span className="block p-3">
        <span className="line-clamp-2 block break-words text-sm font-medium leading-snug text-foreground">
          {video.title}
        </span>
        {meta.length > 0 ? (
          <span className="mt-1 flex flex-wrap gap-x-3 break-words text-xs text-muted">
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </span>
        ) : null}
        <span className="mt-2 inline-flex items-center gap-1.5 text-xs text-[var(--accent-soft)]">
          Watch on YouTube
          <Icon name="external-link" className="h-3.5 w-3.5" />
          <span className="sr-only">(opens in a new tab)</span>
        </span>
      </span>
    </a>
  );
}

export function YoutubeCards({ videos, link }: { videos: YoutubeVideo[]; link: LinkedHighlight }) {
  if (videos.length === 0) return null;
  return (
    <section aria-label="Videos found">
      <p className="mb-2 text-xs font-medium text-muted">
        Videos found <span className="tabular-nums">({videos.length})</span>
      </p>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {videos.map((v) => (
          <li key={v.id} className="min-w-0">
            <VideoCard video={v} link={link} />
          </li>
        ))}
      </ul>
    </section>
  );
}
