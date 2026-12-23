"use client";

// The architect's answer, drawn: the Mermaid blueprint as a diagram you can
// touch, then the risks and the build order as two short cards. The full
// written answer stays below it. If the answer has no diagram the lens shows
// nothing, so the plain text is never hidden by mistake.

import { useMemo } from "react";

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { tapWords, useTouch } from "@/lib/touch";

import { MermaidDiagram } from "../diagram";
import { extractMermaidBlocks, parseMermaid } from "../diagram/parse-mermaid";
import { capitalFirst } from "../shared/sentence";
import type { LensProps } from "../types";
import { parseArchitectAnswer, type Item } from "./answer-parts";
import { blockById, type BlockId } from "./blocks";
import { askForMissing, blocksInRequest, checkBlocks } from "./blocks-check";

function Card({
  title,
  icon,
  items,
  numbered,
}: {
  title: string;
  icon: "alert-triangle" | "list-checks";
  items: Item[];
  numbered: boolean;
}) {
  return (
    <section className="rounded-2xl border border-hairline bg-[#14141b] p-5">
      <h3 className="flex items-center gap-2.5 font-display text-2xl text-foreground">
        <Icon name={icon} className="h-5 w-5 text-[color-mix(in_oklab,var(--room)_65%,white)]" />
        {title}
      </h3>
      <ol className="mt-4 space-y-3">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-foreground">
            <span
              aria-hidden
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 text-[12px] tabular-nums text-muted"
            >
              {numbered ? i + 1 : <Icon name="chevron-right" className="h-3.5 w-3.5" />}
            </span>
            <span className="min-w-0">
              {item.lead ? <span className="font-medium">{item.lead}. </span> : null}
              <span className={item.lead ? "text-muted" : undefined}>{capitalFirst(item.text)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The visitor picked blocks: show which of them are in the drawing, and offer to ask for the rest. */
function YourBlocks({ picked, labels, onAsk }: { picked: BlockId[]; labels: string[]; onAsk?: (text: string) => void }) {
  const { drawn, missing } = checkBlocks(picked, labels);
  return (
    <section className="rounded-2xl border border-hairline bg-[#101016] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-medium text-foreground">
            {missing.length === 0
              ? `All ${picked.length} of your blocks are in the drawing`
              : `${drawn.length} of your ${picked.length} blocks are in the drawing`}
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">
            {missing.length === 0
              ? "The names can differ a little."
              : "The architect may have left them out on purpose. Compared by name."}
          </p>
        </div>
        {missing.length > 0 && onAsk ? (
          <Button size="sm" variant="secondary" icon="plus" onClick={() => onAsk(askForMissing(missing))}>
            {missing.length === 1 ? "Ask for the missing one" : `Ask for the missing ${missing.length}`}
          </Button>
        ) : null}
      </div>
      <ul className="mt-3 flex list-none flex-wrap gap-1.5 p-0">
        {picked.map((id) => {
          const ok = drawn.includes(id);
          return (
            <li
              key={id}
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] ${
                ok ? "border-hairline text-muted" : "border-hue-amber/40 bg-hue-amber/10 text-foreground"
              }`}
            >
              <Icon name={ok ? "check" : "x"} className={`h-3.5 w-3.5 ${ok ? "text-hue-green" : "text-hue-amber"}`} />
              {blockById(id)?.label}
              <span className="sr-only">{ok ? "is in the drawing" : "is not in the drawing"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ArchitectLens({ run, busy, onAsk }: LensProps) {
  const touch = useTouch();
  const diagrams = useMemo(() => extractMermaidBlocks(run.answer).slice(0, 2), [run.answer]);
  const parts = useMemo(() => parseArchitectAnswer(run.answer), [run.answer]);
  const picked = useMemo(() => blocksInRequest(run.prompt), [run.prompt]);
  const labels = useMemo(
    () =>
      diagrams.flatMap((source) => {
        const parsed = parseMermaid(source);
        return parsed.ok ? parsed.diagram.nodes.map((n) => n.label) : [];
      }),
    [diagrams],
  );
  if (diagrams.length === 0) return null;
  const hint = "Click any part to ask about it. Play the flow to watch a request travel through.";

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div>
          <h2 className="font-display text-3xl text-foreground">The blueprint</h2>
          <p className="mt-1 text-sm text-muted">{touch ? tapWords(hint) : hint}</p>
        </div>
        {diagrams.map((source, i) => (
          <MermaidDiagram key={i} source={source} onAsk={busy ? undefined : onAsk} />
        ))}
      </section>
      {picked.length > 0 && labels.length > 0 && !busy ? <YourBlocks picked={picked} labels={labels} onAsk={onAsk} /> : null}
      {parts.risks.length > 0 || parts.buildFirst.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {parts.risks.length > 0 ? <Card title="Main risks" icon="alert-triangle" items={parts.risks} numbered={false} /> : null}
          {parts.buildFirst.length > 0 ? (
            <Card title="Build this first" icon="list-checks" items={parts.buildFirst} numbered />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
