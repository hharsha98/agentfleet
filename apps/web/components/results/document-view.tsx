"use client";

// A written answer as a readable document: comfortable text, real headings,
// and, from three headings on, a small "In this answer" list that jumps to
// each part. While the answer is still being written the list waits, so it
// never changes under the reader's pointer.

import { useId, useMemo } from "react";

import { MessageMarkdown, type LensHides } from "@/components/message-markdown";

import { extractHeadings, tocEntries, TOC_FROM } from "./markdown-toc";
import type { LinkedHighlight } from "./use-linked-highlight";

export function DocumentView({
  text,
  running = false,
  link,
  hides,
}: {
  text: string;
  running?: boolean;
  link?: LinkedHighlight;
  hides?: LensHides;
}) {
  const prefix = `${useId().replace(/[^a-zA-Z0-9]/g, "")}-`;
  const toc = useMemo(() => tocEntries(extractHeadings(text, prefix)), [text, prefix]);

  function jump(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }

  return (
    <div aria-busy={running || undefined}>
      {!running && toc.length >= TOC_FROM ? (
        <nav aria-label="In this answer" className="mb-8 max-w-[70ch] border-b border-hairline pb-5">
          <p className="mb-2.5 text-[13px] text-muted">In this answer</p>
          <ul className="flex list-none flex-wrap gap-2 p-0">
            {toc.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => jump(h.id)}
                  className="kit-t kit-focus kit-press min-h-9 rounded-[18px] border border-hairline px-3 py-1.5 text-left text-[13px] leading-snug text-foreground hover:border-white/25 hover:bg-white/[0.05]"
                >
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <MessageMarkdown text={text} variant="document" idPrefix={prefix} link={link} hides={hides} streaming={running} />
    </div>
  );
}
