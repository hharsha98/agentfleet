"use client";

import { useRef, useState, type FormEvent } from "react";

import { Button, Chip, ElapsedTime, Field, LinkButton, Skeleton, TextInput } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { searchDocuments } from "./api";
import {
  askAgentHref,
  highlightSegments,
  scoreLabel,
  scorePercent,
  type ScoreTone,
  type SearchResult,
} from "./logic";

// These match the two sample documents on this page.
const EXAMPLE_QUESTIONS = [
  "How long do refunds take?",
  "What should I do if my card is blocked?",
  "Which database does Agent Fleet use?",
];

const TONE_BAR: Record<ScoreTone, string> = {
  close: "bg-hue-green",
  related: "bg-hue-blue",
  weak: "bg-muted",
};

type SearchState =
  | { phase: "idle" }
  | { phase: "loading"; query: string; startedAt: number }
  | { phase: "error"; query: string; message: string }
  | { phase: "done"; query: string; results: SearchResult[]; tookMs: number | null };

function ScoreBar({ score }: { score: number }) {
  const pct = scorePercent(score);
  const { tone, label } = scoreLabel(score);
  return (
    <div className="flex items-center gap-2.5" role="img" aria-label={`${label}, relevance ${pct} percent`}>
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10 sm:w-32">
        <div
          className={cx(
            "h-full w-full origin-left transition-transform duration-[180ms] ease-[var(--ease-out)] motion-reduce:transition-none",
            TONE_BAR[tone],
          )}
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
      <span className="text-sm font-semibold tabular-nums">{pct}%</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
}

function ResultCard({ result, rank, query }: { result: SearchResult; rank: number; query: string }) {
  const segments = highlightSegments(result.text, query);
  return (
    <li
      className="kit-pop-in rounded-xl border border-hairline bg-surface-0 p-4"
      style={{ animationDelay: `${Math.min(rank - 1, 5) * 60}ms` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-hairline bg-surface-2 text-xs font-semibold tabular-nums"
          >
            {rank}
          </span>
          <p className="min-w-0 truncate text-sm font-medium" title={result.filename}>
            {result.filename}
          </p>
          <span className="shrink-0 text-xs text-muted">part {result.chunk_index + 1}</span>
        </div>
        <ScoreBar score={result.score} />
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
        {segments.map((s, i) =>
          s.hit ? (
            <mark
              key={i}
              className="rounded-sm bg-accent/25 px-0.5 font-semibold text-foreground underline decoration-[var(--accent-soft)] decoration-1 underline-offset-2"
            >
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </p>
    </li>
  );
}

export function AskPanel({ hasDocs, docsLoading }: { hasDocs: boolean; docsLoading: boolean }) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ phase: "idle" });
  const latest = useRef(0);

  async function run(raw: string) {
    const q = raw.trim();
    if (!q) return;
    const ticket = ++latest.current;
    setState({ phase: "loading", query: q, startedAt: Date.now() });
    const res = await searchDocuments(q, 5);
    if (ticket !== latest.current) return;
    if (res.ok) {
      setState({ phase: "done", query: q, results: res.value.results, tookMs: res.value.tookMs });
    } else {
      setState({ phase: "error", query: q, message: res.message });
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(query);
  }

  const loading = state.phase === "loading";
  const disabled = !hasDocs && !docsLoading;

  return (
    <div>
      <form onSubmit={onSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Your question" className="flex-1">
          <TextInput
            value={query}
            maxLength={500}
            placeholder="Ask anything the documents might answer"
            onChange={(e) => setQuery(e.target.value)}
            disabled={disabled}
          />
        </Field>
        <Button type="submit" icon="search" loading={loading} disabled={disabled || !query.trim()}>
          Search
        </Button>
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Example questions">
        <span className="text-xs text-muted">Try:</span>
        {EXAMPLE_QUESTIONS.map((q) => (
          <Chip
            key={q}
            selected={state.phase !== "idle" && state.query === q}
            disabled={disabled || loading}
            onClick={() => {
              setQuery(q);
              void run(q);
            }}
          >
            {q}
          </Chip>
        ))}
      </div>
      {disabled && (
        <p className="mt-3 text-[13px] text-muted">
          Add a document first (or load the samples above) and search will switch on.
        </p>
      )}

      <div aria-live="polite" className="mt-5">
        {state.phase === "loading" && (
          <div aria-busy="true">
            <p className="mb-3 text-sm text-muted">
              Searching for &ldquo;{state.query}&rdquo;{" "}
              <ElapsedTime startedAt={state.startedAt} className="text-xs" />
            </p>
            <div className="space-y-3">
              <Skeleton height={92} className="rounded-xl" />
              <Skeleton height={92} className="rounded-xl" />
            </div>
          </div>
        )}

        {state.phase === "error" && (
          <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
            <p className="flex items-start gap-2 text-sm">
              <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
              {state.message}
            </p>
            <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={() => run(state.query)}>
              Retry
            </Button>
          </div>
        )}

        {state.phase === "done" && state.results.length === 0 && (
          <div className="rounded-xl border border-dashed border-white/20 px-4 py-6 text-center">
            <p className="text-sm font-medium">No close match found</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              An agent asking the same thing would get an empty answer too. Try other words, or add a
              document that covers this.
            </p>
          </div>
        )}

        {state.phase === "done" && state.results.length > 0 && (
          <div>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm font-medium tabular-nums">
                {state.results.length} match{state.results.length === 1 ? "" : "es"} for &ldquo;{state.query}&rdquo;
                {state.tookMs !== null && <span className="font-normal text-muted"> in {state.tookMs} ms</span>}
              </p>
            </div>
            <ol className="space-y-3">
              {state.results.map((r, i) => (
                <ResultCard key={`${r.document_id}-${r.chunk_index}-${i}`} result={r} rank={i + 1} query={state.query} />
              ))}
            </ol>
            <p className="mt-4 text-sm text-muted">
              This is exactly what an agent gets when it calls search_documents.
            </p>
            <LinkButton className="mt-3" variant="secondary" iconRight="arrow-right" href={askAgentHref(state.query)}>
              Ask an agent about this
            </LinkButton>
          </div>
        )}
      </div>
    </div>
  );
}
