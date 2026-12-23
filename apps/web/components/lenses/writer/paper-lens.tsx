"use client";

// The writing on a calm page, with a few buttons to change it. An email is
// split into subject and body with a copy button for each.

import { useMemo } from "react";

import { Button, CopyButton } from "@/components/kit";
import { MessageMarkdown } from "@/components/message-markdown";

import type { LensProps } from "../types";
import { REWRITES, paperPage, readingTime } from "./writer-logic";

export function PaperLens({ run, busy, onAsk }: LensProps) {
  const page = useMemo(() => paperPage(run.answer), [run.answer]);
  if (!page) return null;
  const { email, body, words } = page;

  return (
    <section className="space-y-4">
      <article className="rounded-2xl bg-[#f4efe6] px-6 py-8 text-[#1d1b17] shadow-[0_20px_60px_-24px_rgb(0_0_0/0.7)] sm:px-10 sm:py-10">
        {email ? (
          <div className="mb-6 border-b border-[#1d1b17]/15 pb-4">
            <p className="text-[13px] text-[#1d1b17]/60">Subject</p>
            <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
              <p className="font-display text-[1.75rem] leading-tight">{email.subject}</p>
              <CopyButton text={email.subject} label="Copy subject" />
            </div>
          </div>
        ) : null}
        <div className="paper-text max-w-[62ch] font-serif text-[1.1rem] leading-[1.75] [&_a]:!text-[#3b46a8] [&_a]:underline [&_h1]:!mb-2 [&_h1]:!mt-7 [&_h1]:!font-display [&_h1]:!text-[1.35rem] [&_h1]:!font-normal [&_h1]:!leading-snug [&_h2]:!mb-2 [&_h2]:!mt-7 [&_h2]:!font-display [&_h2]:!text-[1.35rem] [&_h2]:!font-normal [&_h2]:!leading-snug [&_h3]:!mb-2 [&_h3]:!mt-6 [&_h3]:!font-display [&_h3]:!text-[1.35rem] [&_h3]:!font-normal [&_h3]:!leading-snug [&_h4]:!mb-2 [&_h4]:!mt-6 [&_h4]:!font-display [&_h4]:!text-[1.35rem] [&_h4]:!font-normal [&_li]:my-1 [&_p]:my-3">
          <MessageMarkdown text={body} />
        </div>
        <p className="mt-6 text-[13px] text-[#1d1b17]/60">
          {words} {words === 1 ? "word" : "words"}. {readingTime(words)}.
        </p>
      </article>

      {email?.notes ? (
        <section className="rounded-2xl border border-hairline bg-[#14141b] p-5">
          <h3 className="font-display text-2xl text-foreground">What this is based on</h3>
          <div className="mt-3">
            <MessageMarkdown text={email.notes} />
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={body} label={email ? "Copy the email" : "Copy the text"} />
        {REWRITES.map((r) => (
          <Button key={r.label} variant="secondary" size="sm" disabled={busy} onClick={() => onAsk(r.text)}>
            {r.label}
          </Button>
        ))}
      </div>
    </section>
  );
}
