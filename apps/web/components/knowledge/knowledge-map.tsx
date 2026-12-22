"use client";

// The knowledge map: one glowing tile per document, one dot per passage around
// it. It only draws what is really stored. When the visitor asks a question,
// the passages that matched light up (stronger score, brighter dot) and light
// runs from them to the question.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";

import { Button, Skeleton } from "@/components/kit";
import { Icon, type Hue, type IconName } from "@/components/landing/icons";
import { RecordedTag } from "@/components/room";
import { useTouch } from "@/lib/touch";

import type { Doc, Passage } from "./api";
import styles from "./knowledge.module.css";
import { displayName, firstWords, plural, readingTime, shorten, KIND_LABEL, type DocKind, type SearchResult } from "./logic";
import { layoutMap, nearestDot, plotHeight, type DocCell, type Options } from "./map-layout";

const KIND_LOOK: Record<DocKind, { hue: Hue; icon: IconName }> = {
  pdf: { hue: "amber", icon: "file-text" },
  text: { hue: "cyan", icon: "file-text" },
  web: { hue: "green", icon: "globe" },
  note: { hue: "violet", icon: "pencil" },
};

type Hover = { kind: "dot"; docId: string; ordinal: number } | { kind: "tile"; docId: string } | null;

export type MapProps = {
  docs: Doc[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Passage texts already fetched, by document id. */
  details: Record<string, Passage[] | undefined>;
  /** Results of the current question (null when nothing was asked). */
  hits: SearchResult[] | null;
  question: string | null;
  searching: boolean;
  recentIds: ReadonlySet<string>;
  scopeId: string | null;
  onOpen: (docId: string, ordinal?: number) => void;
  onAdd: () => void;
  onSamples: () => void;
};

// A made-up example for the empty room, clearly labelled as such.
const GHOST_DOCS = [
  { id: "g1", count: 14 },
  { id: "g2", count: 9 },
  { id: "g3", count: 22 },
];

function optionsFor(w: number): Options {
  return w < 520 ? { top: 28, label: 34, minCell: 150 } : { top: 34, label: 38, minCell: 190 };
}

// The map is only as tall as what it shows: about 190 px for a few small
// documents, up to 332 px when some have many passages.
function plotHeightFor(docs: number, w: number, mostPassages: number): number {
  const phone = w < 520;
  const base = phone ? 200 : Math.round(190 + (Math.min(mostPassages, 40) / 40) * 142);
  return plotHeight(docs, w, base, optionsFor(w), phone ? 118 : 138);
}

export function KnowledgeMap(props: MapProps) {
  const { docs, loading, error, details, hits, question, searching, recentIds, scopeId } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<Hover>(null);
  const touch = useTouch();
  const empty = !loading && !error && docs.length === 0;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const phone = width > 0 && width < 520;
  const shown = useMemo(
    () => (empty ? GHOST_DOCS : docs.map((d) => ({ id: d.id, count: d.chunk_count }))),
    [empty, docs],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only the phone/wide switch changes it
  const opt = useMemo(() => optionsFor(width), [phone]);
  let plotH = plotHeightFor(shown.length, width, Math.max(0, ...shown.map((d) => d.count)));
  if (empty) plotH = Math.max(plotH, phone ? 300 : 332);
  const cells = useMemo(() => layoutMap(shown, width, plotH, opt), [shown, width, plotH, opt]);
  const cellById = useMemo(() => new Map(cells.map((c) => [c.id, c])), [cells]);
  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);

  // key "docId:ordinal" -> score of the passages that matched the question
  const hitScore = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of hits ?? []) m.set(`${h.document_id}:${h.ordinal}`, h.score);
    return m;
  }, [hits]);
  const asked = hits !== null;

  function plotPoint(e: PointerEvent): { x: number; y: number } | null {
    const r = plotRef.current?.getBoundingClientRect();
    return r ? { x: e.clientX - r.left, y: e.clientY - r.top } : null;
  }

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const root = rootRef.current;
    const p = plotPoint(e);
    if (!root || !p) return;
    root.style.setProperty("--sx", `${e.clientX - root.getBoundingClientRect().left}px`);
    root.style.setProperty("--sy", `${e.clientY - root.getBoundingClientRect().top}px`);
    root.dataset.hover = "true";
    if ((e.target as HTMLElement).closest("[data-tile]")) return;
    const reach = e.pointerType === "touch" ? 20 : 12;
    const hit = empty ? null : nearestDot(cells, p.x, p.y, reach);
    setHover((prev) => {
      if (!hit) return prev?.kind === "dot" ? null : prev;
      if (prev?.kind === "dot" && prev.docId === hit.docId && prev.ordinal === hit.ordinal) return prev;
      return { kind: "dot", docId: hit.docId, ordinal: hit.ordinal };
    });
  }

  function onLeave() {
    const root = rootRef.current;
    if (root) delete root.dataset.hover;
    setHover(null);
  }

  function onPlotClick(e: React.MouseEvent<HTMLDivElement>) {
    if (empty || (e.target as HTMLElement).closest("[data-tile]")) return;
    const r = plotRef.current?.getBoundingClientRect();
    if (!r) return;
    const reach = (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch" ? 22 : 13;
    const hit = nearestDot(cells, e.clientX - r.left, e.clientY - r.top, reach);
    if (hit) props.onOpen(hit.docId, hit.ordinal);
  }

  const cap = captionFor(hover, docById, details, touch, { asked, question, hits, searching, docs: docs.length, empty, loading, error });
  const hoveredDot = hover?.kind === "dot" ? hover : null;
  const lanes = asked && hits && hits.length > 0;

  // Where the question pill sits: top centre of the plot.
  const pill = { x: width / 2, y: 17 };

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label="Map of your documents. Each tile is a document and each dot is one of its passages."
      className="room-stage group/stage [--cap:60px] sm:[--cap:48px]"
      style={{ height: `calc(${plotH}px + var(--cap))` }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-data-[hover=true]/stage:opacity-100"
        style={{
          background:
            "radial-gradient(320px circle at var(--sx, 50%) var(--sy, 50%), color-mix(in oklab, var(--room) 16%, transparent), transparent 70%)",
        }}
      />

      <div
        ref={plotRef}
        className="absolute inset-x-0 top-0 bottom-[var(--cap)]"
        style={{ cursor: hoveredDot ? "pointer" : undefined, touchAction: "manipulation" }}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        onClick={onPlotClick}
      >
        {loading ? <MapSkeleton /> : null}
        {error ? <MapError message={error} onRetry={props.onRetry} /> : null}

        {!loading && !error && width > 0 ? (
          <>
            {/* The top strip: a legend, or the question once one was asked. */}
            {asked && question ? (
              <div
                className="absolute z-[2] flex max-w-[78%] -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#0c0c12] px-3 py-1 text-[12px] text-foreground"
                style={{ left: pill.x, top: 6 }}
              >
                <span
                  aria-hidden
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: "var(--room)", boxShadow: "0 0 10px 1px color-mix(in oklab, var(--room) 70%, transparent)" }}
                />
                <span className="truncate">{shorten(question, 70)}</span>
              </div>
            ) : (
              <p className="pointer-events-none absolute inset-x-0 top-2 z-[2] px-4 text-center text-[12px] leading-tight text-muted">
                {empty ? "An example map. Yours will look like this." : "Each tile is a document. Each dot is one passage of it."}
              </p>
            )}

            <svg
              aria-hidden
              className="pointer-events-none absolute inset-0"
              width={width}
              height={plotH}
              viewBox={`0 0 ${width} ${plotH}`}
              fill="none"
            >
              {lanes && hits
                ? hits.map((h, i) => {
                    const cell = cellById.get(h.document_id);
                    const dot = cell?.dots.find((d) => d.ordinal === h.ordinal);
                    if (!cell) return null;
                    const x = dot ? cell.cx + dot.x : cell.cx;
                    const y = dot ? cell.cy + dot.y : cell.cy;
                    const midY = (y + pill.y) / 2;
                    const d = `M ${x} ${y} Q ${(x + pill.x) / 2 + (x < pill.x ? -14 : 14)} ${midY} ${pill.x} ${pill.y + 12}`;
                    return (
                      <path
                        key={`${h.document_id}-${h.ordinal}`}
                        d={d}
                        pathLength={1}
                        className={styles.run}
                        style={{ "--d": `${i * 70}ms`, opacity: 0.3 + h.score * 0.65 } as CSSProperties}
                        stroke="color-mix(in oklab, var(--room) 75%, white)"
                        strokeWidth={1 + h.score * 1.6}
                        strokeLinecap="round"
                      />
                    );
                  })
                : null}

              {cells.map((cell) => (
                <DotGroup
                  key={cell.id}
                  cell={cell}
                  hue={empty ? "cyan" : KIND_LOOK[docById.get(cell.id)?.kind ?? "text"].hue}
                  ghost={empty}
                  asked={asked}
                  scores={hitScore}
                  hovered={hoveredDot?.docId === cell.id ? hoveredDot.ordinal : null}
                  scoped={scopeId !== null && scopeId !== cell.id}
                />
              ))}
            </svg>

            {cells.map((cell, i) => (
              <DocTile
                key={cell.id}
                cell={cell}
                index={i}
                doc={docById.get(cell.id) ?? null}
                ghost={empty}
                recent={recentIds.has(cell.id)}
                selected={scopeId === cell.id}
                hasHit={asked && (hits ?? []).some((h) => h.document_id === cell.id)}
                dim={asked && !(hits ?? []).some((h) => h.document_id === cell.id)}
                onHover={(on) => setHover(on ? { kind: "tile", docId: cell.id } : null)}
                onOpen={() => props.onOpen(cell.id)}
                onDot={(ordinal) => setHover({ kind: "dot", docId: cell.id, ordinal })}
                onOpenDot={(ordinal) => props.onOpen(cell.id, ordinal)}
              />
            ))}
          </>
        ) : null}

        {empty && width > 0 ? (
          <div className="absolute inset-0 z-[3] flex items-center justify-center px-4">
            <div className="max-w-[26rem] rounded-2xl border border-white/10 bg-[#0c0c12]/90 px-6 py-5 text-center shadow-[var(--e3)] backdrop-blur-sm">
              <h2 className="font-display text-[26px] font-normal leading-tight text-foreground">Nothing to read yet.</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Add a file, a note or a web page. Every passage becomes a dot on this map.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <Button icon="plus" onClick={props.onAdd}>
                  Add something
                </Button>
                <Button variant="ghost" icon="sparkle" onClick={props.onSamples}>
                  Try a sample pack
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div
        aria-live="off"
        className="absolute inset-x-0 bottom-0 z-10 flex h-[var(--cap)] items-center gap-3 border-t border-white/[0.07] bg-[#0a0a10]/70 px-4 backdrop-blur-sm"
      >
        <span
          aria-hidden
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ background: "var(--room)", boxShadow: "0 0 10px 1px color-mix(in oklab, var(--room) 70%, transparent)" }}
        />
        <p
          key={cap.text}
          className={`room-link-in line-clamp-2 min-w-0 flex-1 text-[13px] leading-snug sm:text-sm ${cap.live ? "text-foreground" : "text-muted"}`}
          style={{ "--d": "0ms" } as CSSProperties}
        >
          {cap.text}
        </p>
        {empty ? <RecordedTag kind="sample" /> : null}
      </div>
    </div>
  );
}

function captionFor(
  hover: Hover,
  docById: Map<string, Doc>,
  details: Record<string, Passage[] | undefined>,
  touch: boolean,
  s: {
    asked: boolean;
    question: string | null;
    hits: SearchResult[] | null;
    searching: boolean;
    docs: number;
    empty: boolean;
    loading: boolean;
    error: string | null;
  },
): { text: string; live: boolean } {
  if (hover?.kind === "dot") {
    const doc = docById.get(hover.docId);
    const passage = details[hover.docId]?.find((p) => p.ordinal === hover.ordinal) ?? details[hover.docId]?.[hover.ordinal];
    const name = doc ? shorten(displayName(doc.filename), 36) : "this document";
    const words = passage ? `“${firstWords(passage.text, 14)}”` : "Loading this passage…";
    return { text: `${name}, passage ${hover.ordinal + 1}: ${words}`, live: true };
  }
  if (hover?.kind === "tile") {
    const doc = docById.get(hover.docId);
    if (doc) {
      return {
        text: `${shorten(displayName(doc.filename), 44)}. ${KIND_LABEL[doc.kind]}, ${plural(doc.chunk_count, "passage")}, ${readingTime(doc.chunk_count, doc.size_bytes)}. ${touch ? "Tap" : "Click"} to read it.`,
        live: true,
      };
    }
  }
  if (s.loading) return { text: "Looking at your documents.", live: false };
  if (s.error) return { text: "The map could not load. Try again.", live: false };
  if (s.empty) return { text: "Add something and its passages appear here as dots.", live: false };
  if (s.searching) return { text: "Looking for the passages that fit your question.", live: true };
  if (s.asked && s.hits) {
    if (s.hits.length === 0) return { text: "Nothing in your files fits this question.", live: true };
    const n = new Set(s.hits.map((h) => h.document_id)).size;
    return {
      text: `${plural(s.hits.length, "passage")} from ${plural(n, "document")} match. The brighter the dot, the closer the fit.`,
      live: true,
    };
  }
  return { text: touch ? "Tap a dot to open the document at that passage." : "Point at a dot to read it, or click it to open the document there.", live: false };
}

function DotGroup({
  cell,
  hue,
  ghost,
  asked,
  scores,
  hovered,
  scoped,
}: {
  cell: DocCell;
  hue: Hue;
  ghost: boolean;
  asked: boolean;
  scores: Map<string, number>;
  hovered: number | null;
  scoped: boolean;
}) {
  const colour = `var(--hue-${hue})`;
  return (
    <g opacity={ghost ? 0.45 : scoped ? 0.5 : 1}>
      {cell.dots.map((d) => {
        const score = scores.get(`${cell.id}:${d.ordinal}`);
        const lit = score !== undefined;
        const isHover = hovered === d.ordinal;
        const scale = isHover ? 1.5 : lit ? 1.15 + score * 0.5 : 1;
        const opacity = lit || isHover ? 1 : asked ? 0.22 : 0.72;
        return (
          <g key={d.ordinal}>
            {lit ? (
              <circle cx={cell.cx + d.x} cy={cell.cy + d.y} r={11} fill={colour} opacity={0.14 + score * 0.3} />
            ) : null}
            <circle
              className={styles.dot}
              cx={cell.cx + d.x}
              cy={cell.cy + d.y}
              r={4}
              fill={lit || isHover ? "color-mix(in oklab, var(--room) 40%, white)" : colour}
              style={{ transform: `scale(${scale})`, opacity }}
            />
          </g>
        );
      })}
    </g>
  );
}

function DocTile({
  cell,
  index,
  doc,
  ghost,
  recent,
  selected,
  hasHit,
  dim,
  onHover,
  onOpen,
  onDot,
  onOpenDot,
}: {
  cell: DocCell;
  index: number;
  doc: Doc | null;
  ghost: boolean;
  recent: boolean;
  selected: boolean;
  hasHit: boolean;
  dim: boolean;
  onHover: (on: boolean) => void;
  onOpen: () => void;
  onDot: (ordinal: number) => void;
  onOpenDot: (ordinal: number) => void;
}) {
  const [keyDot, setKeyDot] = useState<number | null>(null);
  const kind: DocKind = doc?.kind ?? "text";
  const look = KIND_LOOK[kind];
  const name = doc ? shorten(displayName(doc.filename), 26) : "Example";
  const outer = Math.max(cell.tile / 2, ...cell.dots.map((d) => Math.hypot(d.x, d.y)));
  const labelTop = Math.min(cell.cy + outer + 6, cell.labelY);
  const tileStyle = { width: cell.tile, height: cell.tile, borderRadius: Math.round(cell.tile * 0.3), "--node": `var(--hue-${look.hue})` } as CSSProperties;
  return (
    <>
      <div
        className="absolute z-[1]"
        style={{ left: cell.cx, top: cell.cy, transform: "translate(-50%, -50%)", opacity: ghost ? 0.5 : dim ? 0.55 : 1 }}
      >
        <button
          type="button"
          data-tile
          disabled={ghost}
          tabIndex={ghost ? -1 : 0}
          aria-label={doc ? `${displayName(doc.filename)}, ${KIND_LABEL[kind]}, ${plural(doc.chunk_count, "passage")}. Enter opens it. Arrow keys move between its passages.` : "Example document"}
          aria-hidden={ghost || undefined}
          data-state={hasHit ? "active" : "idle"}
          data-selected={selected ? "true" : undefined}
          className="stage-node room-node-in relative flex min-h-10 min-w-10 cursor-pointer items-center justify-center outline-none disabled:cursor-default"
          style={{ "--d": `${Math.min(index * 40, 400)}ms` } as CSSProperties}
          onPointerEnter={() => onHover(true)}
          onPointerLeave={() => onHover(false)}
          onFocus={() => onHover(true)}
          onBlur={() => {
            setKeyDot(null);
            onHover(false);
          }}
          onKeyDown={(e) => {
            // Arrow keys walk through the passages (the dots) of this document.
            const last = cell.dots.length - 1;
            if (last < 0) return;
            const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (step !== 0) {
              e.preventDefault();
              const next = keyDot === null ? (step > 0 ? 0 : last) : Math.min(last, Math.max(0, keyDot + step));
              setKeyDot(next);
              onDot(next);
            } else if (e.key === "Escape" && keyDot !== null) {
              setKeyDot(null);
              onHover(true);
            }
          }}
          onClick={() => (keyDot !== null ? onOpenDot(keyDot) : onOpen())}
        >
          <span className="stage-tile relative flex items-center justify-center" style={tileStyle} data-state={hasHit ? "active" : "idle"}>
            {recent ? (
              <span
                aria-hidden
                className={`${styles.arrive} absolute inset-0 border-2`}
                style={{ borderRadius: tileStyle.borderRadius, borderColor: "var(--node)" }}
              />
            ) : null}
            <span style={{ color: "color-mix(in oklab, var(--node) 55%, white)", width: cell.tile * 0.44, height: cell.tile * 0.44 }}>
              <Icon name={look.icon} className="block h-full w-full" />
            </span>
          </span>
        </button>
      </div>
      <div
        className="pointer-events-none absolute z-[1] flex w-max max-w-[11rem] -translate-x-1/2 flex-col items-center text-center"
        style={{ left: cell.cx, top: labelTop, opacity: ghost ? 0.5 : dim ? 0.55 : 1 }}
      >
        <span className="stage-label max-w-full truncate px-1.5 py-0.5 text-[12px] leading-tight text-foreground sm:text-[13px]">{name}</span>
        {cell.more > 0 ? <span className="mt-0.5 text-[12px] leading-none text-muted">+ {cell.more} more</span> : null}
      </div>
    </>
  );
}

function MapSkeleton() {
  return (
    <div aria-busy="true" className="absolute inset-0 flex items-center justify-around px-8">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col items-center gap-3">
          <Skeleton width={54} height={54} className="rounded-2xl" />
          <Skeleton width={72} height={10} />
        </div>
      ))}
    </div>
  );
}

function MapError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="absolute inset-0 z-[3] flex flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="stage-tile flex h-12 w-12 items-center justify-center" style={{ "--node": "var(--hue-red)" } as CSSProperties}>
        <span className="h-5 w-5 text-foreground">
          <Icon name="alert-triangle" className="block h-full w-full" />
        </span>
      </span>
      <p className="max-w-[34ch] text-sm leading-snug text-foreground">{message}</p>
      <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
