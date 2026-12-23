"use client";

// The reader: one document as continuous text, split into its passages. The
// passage a search found is marked and scrolled to, and a small navigator at
// the side jumps between passages.

import { useEffect, useMemo, useRef, useState } from "react";

import { Button, CopyButton, Drawer, Select, SkeletonText } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { HUE_CLASS, roomById } from "@/lib/rooms";

import { getDocument, type DocDetail } from "./api";
import { displayName, firstWords, highlightSegments, KIND_LABEL, parseBlocks, boldPieces, plural, readingTime, type Block as BlockT, type LibDoc } from "./logic";

export type ReaderTarget = { docId: string; ordinal?: number; query?: string };

type Props = {
  target: ReaderTarget;
  /** What the list already knows, so the title shows before the text arrives. */
  known: LibDoc | null;
  onClose: () => void;
  onAskPassage: (doc: LibDoc, passage: string) => void;
  onGone: () => void;
};

type Load =
  | { phase: "loading" }
  | { phase: "error"; message: string; notFound: boolean }
  | { phase: "ready"; detail: DocDetail };

export function Reader({ target, known, onClose, onAskPassage, onGone }: Props) {
  const [load, setLoad] = useState<Load>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<number | null>(target.ordinal ?? null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const jumped = useRef(false);

  useEffect(() => {
    let live = true;
    void getDocument(target.docId).then((res) => {
      if (!live) return;
      if (res.ok) setLoad({ phase: "ready", detail: res.value });
      else setLoad({ phase: "error", message: res.message, notFound: Boolean(res.notFound) });
    });
    return () => {
      live = false;
    };
  }, [target.docId, attempt]);

  const detail = load.phase === "ready" ? load.detail : null;
  const doc = detail?.doc ?? known;

  // Scroll to the found passage once the text is there.
  useEffect(() => {
    if (!detail || jumped.current) return;
    jumped.current = true;
    const want = target.ordinal ?? null;
    if (want === null) return;
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-ordinal="${want}"]`);
    el?.scrollIntoView({ block: "center", behavior: "auto" });
  }, [detail, target.ordinal]);

  function jump(ordinal: number) {
    setSelected(ordinal);
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-ordinal="${ordinal}"]`);
    el?.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  const passages = useMemo(() => detail?.passages ?? [], [detail]);
  const chosen = passages.find((p) => p.ordinal === selected) ?? null;
  const allText = useMemo(() => passages.map((p) => p.text).join("\n\n"), [passages]);
  const title = doc ? displayName(doc.filename) : "Document";
  const subtitle = doc
    ? `${KIND_LABEL[doc.kind]}, ${plural(doc.chunk_count, "passage")}, ${readingTime(doc.chunk_count, doc.size_bytes)}`
    : undefined;

  return (
    <Drawer
      open
      onClose={onClose}
      title={title}
      description={subtitle}
      className="sm:w-[46rem]!"
      footer={
        <>
          {detail ? <CopyButton text={chosen?.text ?? allText} label={chosen ? "Copy this passage" : "Copy all the text"} /> : null}
          {doc && detail ? (
            <Button icon="search" onClick={() => onAskPassage(doc, chosen?.text ?? passages[0]?.text ?? "")}>
              {chosen ? "Ask about this passage" : "Ask about this document"}
            </Button>
          ) : null}
          <span aria-hidden className="w-12 shrink-0" />
        </>
      }
    >
      <div ref={bodyRef} className={HUE_CLASS[roomById("documents").hue]}>
        {load.phase === "loading" ? (
          <div aria-busy="true" role="status" className="space-y-6">
            <SkeletonText lines={5} />
            <SkeletonText lines={4} />
            <SkeletonText lines={5} />
          </div>
        ) : null}

        {load.phase === "error" ? (
          <div role="alert" className="py-10 text-center">
            <span aria-hidden className="stage-tile mx-auto flex h-12 w-12 items-center justify-center">
              <Icon name="alert-triangle" className="h-6 w-6 text-foreground" />
            </span>
            <p className="mt-4 font-display text-[26px] leading-tight text-foreground">
              {load.notFound ? "This document is gone." : "We could not open it."}
            </p>
            <p className="mx-auto mt-1.5 max-w-[40ch] text-sm leading-relaxed text-muted">{load.message}</p>
            <div className="mt-5 flex justify-center gap-2">
              {load.notFound ? (
                <Button variant="secondary" onClick={onGone}>
                  Back to my documents
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  icon="refresh"
                  onClick={() => {
                    setLoad({ phase: "loading" });
                    setAttempt((n) => n + 1);
                  }}
                >
                  Try again
                </Button>
              )}
            </div>
          </div>
        ) : null}

        {detail ? (
          passages.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">This document has no readable text.</p>
          ) : (
            <div className="grid gap-5 sm:grid-cols-[3.25rem_minmax(0,1fr)] sm:gap-6">
              <nav aria-label="Passages" className="sm:sticky sm:top-0 sm:self-start">
                {passages.length > 18 ? (
                  <Select
                    aria-label="Jump to a passage"
                    value={selected ?? ""}
                    onChange={(e) => jump(Number(e.target.value))}
                  >
                    <option value="" disabled>
                      Jump to a passage
                    </option>
                    {passages.map((p) => (
                      <option key={p.ordinal} value={p.ordinal}>
                        Passage {p.ordinal + 1}
                      </option>
                    ))}
                  </Select>
                ) : (
                  <ol className="flex flex-wrap gap-1.5 sm:flex-col">
                    {passages.map((p) => (
                      <li key={p.ordinal}>
                        <button
                          type="button"
                          onClick={() => jump(p.ordinal)}
                          aria-label={`Passage ${p.ordinal + 1}: ${firstWords(p.text, 6)}`}
                          aria-current={selected === p.ordinal ? "true" : undefined}
                          className={`kit-focus kit-t flex h-10 w-10 items-center justify-center rounded-lg border text-[13px] tabular-nums sm:h-9 sm:w-full ${
                            selected === p.ordinal
                              ? "border-[var(--room)] bg-[color-mix(in_oklab,var(--room)_20%,transparent)] text-foreground"
                              : "border-white/12 text-muted hover:bg-white/[0.06] hover:text-foreground"
                          }`}
                        >
                          {p.ordinal + 1}
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </nav>

              <article className="min-w-0 max-w-[66ch]">
                {passages.map((p, i) => {
                  const found = target.ordinal === p.ordinal;
                  const isSel = selected === p.ordinal;
                  return (
                    <section
                      key={p.ordinal}
                      data-ordinal={p.ordinal}
                      onClick={() => setSelected(p.ordinal)}
                      className="scroll-mt-2 cursor-pointer"
                    >
                      {i > 0 ? (
                        <div aria-hidden className="flex items-center gap-2 pb-1 pt-2 text-[12px] tabular-nums text-muted/80">
                          <span className="w-5 text-right">{p.ordinal + 1}</span>
                          <span className="h-px flex-1 bg-white/[0.08]" />
                        </div>
                      ) : null}
                      <div className={`-mx-3 rounded-lg px-3 py-1 ${isSel ? "bg-[color-mix(in_oklab,var(--room)_12%,transparent)]" : "hover:bg-white/[0.03]"}`}>
                        {found ? <p className="room-ink mb-1 text-[12px] font-medium">Your question found this passage</p> : null}
                        {parseBlocks(p.text).map((block, bi) => (
                          <Block key={bi} block={block} query={target.query ?? ""} />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </article>
            </div>
          )
        ) : null}
      </div>
    </Drawer>
  );
}

/** One heading, list item or paragraph, with **bold** and the found words marked. */
function Block({ block, query }: { block: BlockT; query: string }) {
  const inline = boldPieces(block.text).map((piece, i) => {
    const marked = highlightSegments(piece.text, query).map((s, j) =>
      s.hit ? (
        <mark key={j} className="rounded-sm bg-[color-mix(in_oklab,var(--room)_30%,transparent)] text-foreground">
          {s.text}
        </mark>
      ) : (
        <span key={j}>{s.text}</span>
      ),
    );
    return piece.bold ? (
      <strong key={i} className="font-semibold text-foreground">
        {marked}
      </strong>
    ) : (
      <span key={i}>{marked}</span>
    );
  });
  if (block.kind === "h") {
    return <h3 className={`mb-1 mt-3 font-medium text-foreground ${block.level <= 1 ? "font-display text-[24px] font-normal" : "text-base"}`}>{inline}</h3>;
  }
  if (block.kind === "li") {
    return (
      <p className="relative my-1 pl-4 text-[15px] leading-[1.7] text-foreground/95 before:absolute before:left-0.5 before:top-[0.8em] before:h-1 before:w-1 before:rounded-full before:bg-muted">
        {inline}
      </p>
    );
  }
  return <p className="my-2 text-[15px] leading-[1.75] text-foreground/95">{inline}</p>;
}
