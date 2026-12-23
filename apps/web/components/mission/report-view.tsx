"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AgentGlyph } from "@/components/agent-visual";
import { Button, CopyButton, DownloadButton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { EmptyRoom } from "@/components/room";
import { buildHandoffPrompt } from "@/components/results/format";
import { apiFetch } from "@/lib/api";

import { agentLabel, plainDuration, shortGoalTitle, stepNo, topAgentSlug } from "./board-logic";
import { buildReportMarkdown, deliverableMarkdown, reportFileName, taskElapsedMs, type MissionRun, type MissionTask } from "./helpers";
import styles from "./mission.module.css";

type Heading = { id: string; text: string; level: number };

/** The finished document in full width: contents, copy, download, save, follow-up, who wrote what. */
export function ReportView({
  run,
  tasks,
  nowMs,
  onOpen,
}: {
  run: MissionRun;
  tasks: MissionTask[];
  nowMs: number;
  onOpen: (taskId: string) => void;
}) {
  const body = deliverableMarkdown(tasks);
  const partial = run.status !== "done";
  const bodyRef = useRef<HTMLDivElement>(null);
  const [toc, setToc] = useState<Heading[]>([]);
  // "idle" until tried; a 404 or 405 means this server has no such route: the button disappears.
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "failed" | "unavailable">("idle");

  useEffect(() => {
    const root = bodyRef.current;
    if (!root) return;
    const found: Heading[] = [];
    root.querySelectorAll<HTMLElement>("h3, h4").forEach((el, i) => {
      el.id = `report-part-${i}`;
      found.push({ id: el.id, text: el.textContent ?? "", level: el.tagName === "H4" ? 2 : 1 });
    });
    setToc(found);
  }, [body]);

  async function saveToDocuments() {
    setSave("saving");
    try {
      const res = await apiFetch("/api/v1/documents/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: shortGoalTitle(run.goal), text: buildReportMarkdown(run, agentLabel, nowMs) }),
      });
      setSave(res.status === 404 || res.status === 405 ? "unavailable" : res.ok ? "saved" : "failed");
    } catch {
      setSave("failed");
    }
  }

  function jump(id: string) {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  }

  if (!body) {
    return (
      <EmptyRoom
        icon="file-text"
        title="The report is not ready yet"
        body="It appears here as soon as a step has finished its work."
      />
    );
  }

  const markdown = buildReportMarkdown(run, agentLabel, nowMs);
  const lead = topAgentSlug(tasks);
  const writers = [...tasks].filter((t) => t.status === "done").sort((a, b) => a.ordinal - b.ordinal);

  return (
    <div className="grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-14">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="flex flex-wrap gap-2 lg:flex-col lg:items-stretch">
          <CopyButton text={markdown} label="Copy" size="md" />
          <DownloadButton text={markdown} filename={reportFileName(run.goal)} mime="text/markdown" label="Download" size="md" />
          {save !== "unavailable" ? (
            <Button
              variant="secondary"
              icon={save === "saved" ? "check" : "bookmark"}
              loading={save === "saving"}
              onClick={() => void saveToDocuments()}
              disabled={save === "saved"}
            >
              {save === "saved" ? "Saved to Documents" : "Save to Documents"}
            </Button>
          ) : null}
          <Link
            href={`/chat?agent=${encodeURIComponent(lead)}&prompt=${encodeURIComponent(
              buildHandoffPrompt("I have a follow-up question about this report.", body),
            )}`}
            className="kit-t kit-focus kit-press inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-hairline bg-surface-2 px-4 text-sm font-medium text-foreground hover:bg-surface-3"
          >
            <Icon name="chat" className="h-[18px] w-[18px]" />
            Ask a follow-up
          </Link>
        </div>
        {save === "failed" ? (
          <p role="alert" className="mt-3 text-[13px] text-danger-soft">
            That did not save. Try again in a moment.
          </p>
        ) : null}
        {save === "saved" ? (
          <p role="status" className="mt-3 text-[13px] text-muted">
            It is in your <Link href="/documents" className="underline underline-offset-2">documents</Link> now.
          </p>
        ) : null}
        {toc.length > 1 ? (
          <nav aria-label="Contents" className="mt-7 hidden lg:block">
            <p className="mb-2 text-xs text-muted">In this report</p>
            <ul className="space-y-0.5 border-l border-white/10">
              {toc.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => jump(h.id)}
                    className={`kit-t kit-focus block min-h-8 w-full cursor-pointer truncate py-1 pr-1 text-left text-[13px] text-muted hover:text-foreground ${
                      h.level === 2 ? "pl-6" : "pl-3"
                    }`}
                  >
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </aside>

      <article aria-label="Mission report" className="min-w-0">
        {partial ? (
          <p role="note" className="mb-6 rounded-xl border border-hue-amber/35 bg-hue-amber/[0.08] px-4 py-3 text-sm text-warn-soft">
            This report is partial. It holds what the fleet has produced so far.
          </p>
        ) : null}
        <div ref={bodyRef} className={styles.reportBody}>
          <MessageMarkdown text={body} />
        </div>

        <section aria-label="Who wrote what" className="mt-14 border-t border-hairline pt-8">
          <h2 className="text-lg font-medium">Who wrote what</h2>
          <ul className="mt-4 divide-y divide-white/[0.06]">
            {writers.map((t) => {
              const took = plainDuration(taskElapsedMs(t, nowMs));
              const name = agentLabel(t.agent_slug, t.agent_name);
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(t.id)}
                    className="kit-t kit-focus flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-white/[0.04]"
                  >
                    <AgentGlyph slug={t.agent_slug} name={name} size="md" />
                    <span className="min-w-0 flex-1 text-[15px] leading-snug">
                      <span className="text-foreground">{name}</span>
                      <span className="text-muted">, step {stepNo(t.ordinal)}: {t.title}</span>
                    </span>
                    {took ? <span className="shrink-0 text-[13px] tabular-nums text-muted">{took}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </article>
    </div>
  );
}
