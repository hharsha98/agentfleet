"use client";

// Copy, Download .md and one extra link (Open in studio / Open in Chat).

import type { ReactNode } from "react";

import { CopyButton, DownloadButton, LinkButton } from "@/components/kit";
import { buildMarkdown, type Source } from "@/components/studio/tool-meta";

export function TurnActions({
  agentName,
  agentSlug,
  prompt,
  answer,
  sources,
  modelLabel,
  linkHref,
  linkLabel,
  extra,
}: {
  agentName: string;
  agentSlug: string;
  prompt: string;
  answer: string;
  sources: Source[];
  modelLabel?: string;
  /** e.g. the studio page with this prompt prefilled. */
  linkHref?: string;
  linkLabel?: string;
  extra?: ReactNode;
}) {
  const md = buildMarkdown({ agentName, prompt, answer, sources, modelLabel });
  const filename = `${agentSlug}-${new Date().toISOString().slice(0, 10)}.md`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CopyButton text={answer} label="Copy answer" className="min-w-[8rem]" />
      <DownloadButton text={md} filename={filename} mime="text/markdown" label="Download .md" />
      {linkHref && linkLabel ? (
        <LinkButton href={linkHref} size="sm" iconRight="arrow-right">
          {linkLabel}
        </LinkButton>
      ) : null}
      {extra}
    </div>
  );
}
