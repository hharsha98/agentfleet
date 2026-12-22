"use client";

// What a question found: the matching passages, and an optional written answer.

import { useRef, useState } from "react";

import { Button, Skeleton } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { RoomPanel } from "@/components/room";
import { plainText } from "@/lib/plain-text";

import type { Doc } from "./api";
import styles from "./knowledge.module.css";
import {
  displayName,
  highlightSegments,
  KIND_LABEL,
  plural,
  scoreFit,
  shorten,
  splitCitations,
  startFragment,
  endFragment,
  type SearchResult,
} from "./logic";
import type { AskState } from "./use-ask";
import type { AnswerState } from "./use-answer";

type FindingsProps = {
  ask: AskState;
  docById: Map<string, Doc>;
  answer: AnswerState;
  onWrite: (results: SearchResult[]) => void;
  onStopAnswer: () => void;
  onRetry: () => void;
  onOpen: (docId: string, ordinal: number) => void;
  onAdd: () => void;
};

const BAR: Record<"close" | "related" | "weak", string> = {
  close: "var(--hue-green)",
  related: "var(--hue-blue)",
  weak: "rgb(161 161 170)",
};

export function Findings({ ask, docById, answer, onWrite, onStopAnswer, onRetry, onOpen, onAdd }: FindingsProps) {
  const [flashing, setFlashing] = useState<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);

  if (ask.phase === "idle") return null;

  function jumpTo(n: number) {
    const el = listRef.current?.children[n - 1] as HTMLElement | undefined;
    if (!el) return;
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    setFlashing(null);
    requestAnimationFrame(() => setFlashing(n));
  }

  if (ask.phase === "loading") {
    return (
      <RoomPanel title="Looking through your files" hint={`Your question: “${shorten(ask.query, 80)}”`} className="mt-8">
        <div aria-busy="true" className="space-y-4" role="status">
          <Skeleton height={20} width="40%" />
          <Skeleton height={64} />
          <Skeleton height={64} />
        </div>
      </RoomPanel>
    );
  }

  if (ask.phase === "error") {
    return (
      <RoomPanel className="mt-8">
        <div role="alert" className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-start gap-2.5 text-sm leading-relaxed">
            <Icon name="alert-triangle" className="mt-0.5 h-5 w-5 shrink-0 text-danger-soft" />
            {ask.message}
          </p>
          <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
            Try again
          </Button>
        </div>
      </RoomPanel>
    );
  }

  if (ask.results.length === 0) {
    return (
      <RoomPanel className="mt-8">
        <div role="status" className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-[26px] font-normal leading-tight text-foreground">Nothing in your files fits this.</h2>
            <p className="mt-1.5 max-w-[56ch] text-sm leading-relaxed text-muted">
              An agent asking the same thing would come back empty too. Try other words, or add a document that covers it.
            </p>
          </div>
          <Button icon="plus" onClick={onAdd}>
            Add a document about this
          </Button>
        </div>
      </RoomPanel>
    );
  }

  const results = ask.results;
  const docsHit = new Set(results.map((r) => r.document_id)).size;
  const working = answer.phase === "working";

  return (
    <RoomPanel
      className="mt-8"
      title="Found in your files"
      hint={`${plural(results.length, "passage")} in ${plural(docsHit, "document")}, best fit first.`}
      action={
        answer.phase === "idle" ? (
          <Button icon="sparkle" onClick={() => onWrite(results)}>
            Write me an answer from these
          </Button>
        ) : null
      }
    >
      {answer.phase !== "idle" ? (
        <div className={`${styles.rise} mb-6 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:p-5`} aria-live="polite">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h3 className="room-ink text-sm font-medium">Your answer</h3>
            {working ? (
              <Button variant="ghost" size="sm" icon="square" onClick={onStopAnswer}>
                Stop
              </Button>
            ) : (
              <Button variant="ghost" size="sm" icon="refresh" onClick={() => onWrite(results)}>
                Write it again
              </Button>
            )}
          </div>
          {answer.text ? (
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground">
              {splitCitations(plainText(answer.text), results.length).map((piece, i) =>
                piece.kind === "text" ? (
                  <span key={i}>{piece.text}</span>
                ) : (
                  <button
                    key={i}
                    type="button"
                    onClick={() => jumpTo(piece.n)}
                    aria-label={`Passage ${piece.n}, jump to it`}
                    className="kit-focus room-ink mx-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-md border border-white/20 bg-white/[0.06] px-1 align-baseline text-[12px] font-medium leading-none hover:bg-white/15"
                  >
                    {piece.n}
                  </button>
                ),
              )}
              {working ? <span aria-hidden className={`${styles.writing} ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 rounded-sm bg-[var(--room)]`} /> : null}
            </p>
          ) : working ? (
            <p className="text-sm text-muted">Reading the passages and writing…</p>
          ) : null}
          {answer.phase === "done" ? (
            <p className="mt-3 text-[13px] leading-snug text-muted">
              Written only from the passages below. The numbers point to them. If a fact has no number, check it yourself.
            </p>
          ) : null}
          {answer.phase === "error" ? (
            <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger-soft">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
              {answer.message}
            </p>
          ) : null}
        </div>
      ) : null}

      <ol ref={listRef} className="divide-y divide-white/[0.07]">
        {results.map((r, i) => (
          <Finding
            key={`${r.document_id}-${r.ordinal}`}
            result={r}
            n={i + 1}
            query={ask.query}
            doc={docById.get(r.document_id) ?? null}
            flash={flashing === i + 1}
            onOpen={() => onOpen(r.document_id, r.ordinal)}
          />
        ))}
      </ol>
    </RoomPanel>
  );
}

function Finding({
  result,
  n,
  query,
  doc,
  flash,
  onOpen,
}: {
  result: SearchResult;
  n: number;
  query: string;
  doc: Doc | null;
  flash: boolean;
  onOpen: () => void;
}) {
  const { tone, label, step } = scoreFit(result.score, query, plainText(result.text));
  const total = doc?.chunk_count;
  const body = startFragment(plainText(result.text));
  const isLast = total !== undefined && result.ordinal + 1 >= total;
  const segments = highlightSegments(isLast ? body : endFragment(body), query);
  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className={`${flash ? styles.flash : ""} rounded-xl`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden
              className="room-ink flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.05] text-[13px] font-medium tabular-nums"
            >
              {n}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground" title={result.filename}>
                {displayName(result.filename)}
              </p>
              <p className="text-xs text-muted">
                {doc ? `${KIND_LABEL[doc.kind]}, ` : ""}passage {result.ordinal + 1}
                {total ? ` of ${total}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <span aria-hidden className="flex gap-1">
              {[1, 2, 3].map((i) => (
                <span key={i} className="h-1.5 w-6 rounded-full bg-white/10" style={i <= step ? { background: BAR[tone] } : undefined} />
              ))}
            </span>
            <span className="text-[13px] font-medium text-foreground">{label}</span>
          </div>
        </div>
        <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-foreground/95">
          {segments.map((s, i) =>
            s.hit ? (
              <mark key={i} className="rounded-sm bg-[color-mix(in_oklab,var(--room)_28%,transparent)] px-0.5 text-foreground">
                {s.text}
              </mark>
            ) : (
              <span key={i}>{s.text}</span>
            ),
          )}
        </p>
        <div className="mt-3">
          <Button variant="ghost" size="sm" iconRight="arrow-right" onClick={onOpen}>
            Open in the document
          </Button>
        </div>
      </div>
    </li>
  );
}
