"use client";

// A verdict dial with five positions, the verdict in big serif type, and the
// two sides of the evidence. It appears only when the answer has the
// `Verdict:` line the bench asks for.

import { useEffect, useMemo, useState } from "react";

import { Icon } from "@/components/landing/icons";

import { capitalFirst } from "../shared/sentence";
import type { LensProps } from "../types";
import { parseEvidence, parseVerdict, VERDICTS, type Verdict } from "./verdict";
import type { Item } from "../architect/answer-parts";

const COLOURS: Record<Verdict, string> = {
  False: "var(--hue-red)",
  Misleading: "var(--hue-amber)",
  "Not proven": "#9a9aa6",
  "Mostly true": "color-mix(in oklab, var(--hue-green) 60%, #e6f5a0)",
  True: "var(--hue-green)",
};

const SUMMARY: Record<Verdict, string> = {
  False: "The evidence says this is wrong.",
  Misleading: "There is a grain of truth, but it gives the wrong picture.",
  "Not proven": "There is not enough solid evidence either way.",
  "Mostly true": "Right in the main, with some details to watch.",
  True: "The evidence backs this up.",
};

const CX = 150;
const CY = 150;
const R = 118;
const STEP = 36;

function point(angleDeg: number, r: number): [number, number] {
  const a = ((180 + angleDeg) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
}

function arc(from: number, to: number): string {
  const [x1, y1] = point(from, R);
  const [x2, y2] = point(to, R);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${R} ${R} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function Dial({ verdict, index }: { verdict: Verdict; index: number }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 80);
    return () => window.clearTimeout(t);
  }, []);
  const target = -90 + (index + 0.5) * STEP;
  const colour = COLOURS[verdict];
  return (
    <div className="flex flex-col items-center gap-2">
      <svg viewBox="0 0 300 175" role="img" aria-label={`Verdict: ${verdict}`} className="h-auto w-full max-w-[26rem]">
        {VERDICTS.map((v, i) => (
          <path
            key={v}
            d={arc(i * STEP + 1.5, (i + 1) * STEP - 1.5)}
            fill="none"
            stroke={COLOURS[v]}
            strokeWidth={i === index ? 26 : 18}
            strokeLinecap="butt"
            opacity={i === index ? 1 : 0.38}
            style={{ transition: "stroke-width 400ms var(--ease-out), opacity 400ms var(--ease-out)" }}
          />
        ))}
        <g
          className="motion-reduce:!transition-none"
          style={{
            transformOrigin: `${CX}px ${CY}px`,
            transform: `rotate(${ready ? target : -90}deg)`,
            transition: "transform 900ms cubic-bezier(0.34, 1.25, 0.5, 1)",
          }}
        >
          <path d={`M ${CX - 5} ${CY} L ${CX} ${CY - 92} L ${CX + 5} ${CY} Z`} fill="#f4f4f5" />
        </g>
        <circle cx={CX} cy={CY} r={9} fill="#f4f4f5" stroke="#0c0c12" strokeWidth={3} />
      </svg>
      <p className="font-display text-[3.25rem] leading-none text-foreground" style={{ textShadow: `0 0 28px color-mix(in oklab, ${colour} 45%, transparent)` }}>
        {verdict}
      </p>
      <p className="max-w-sm text-center text-sm text-muted">{SUMMARY[verdict]}</p>
      <p className="mt-1 flex w-full max-w-[26rem] justify-between text-[13px] text-muted" aria-hidden>
        <span>False</span>
        <span>True</span>
      </p>
    </div>
  );
}

function Side({ title, tone, items }: { title: string; tone: "for" | "against" | "found"; items: Item[] }) {
  return (
    <section className="rounded-2xl border border-hairline bg-[#14141b] p-5">
      <h3 className="flex items-center gap-2.5 font-display text-2xl text-foreground">
        <Icon name={tone === "for" ? "thumbs-up" : tone === "against" ? "thumbs-down" : "search"} className={`h-5 w-5 ${tone === "for" ? "text-hue-green" : tone === "against" ? "text-hue-red" : "text-hue-blue"}`} />
        {title}
      </h3>
      <ul className="mt-4 space-y-3">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 text-[15px] leading-relaxed">
            <span aria-hidden className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${tone === "for" ? "bg-hue-green" : tone === "against" ? "bg-hue-red" : "bg-hue-blue"}`} />
            <span>
              {item.lead ? <span className="font-medium text-foreground">{item.lead}. </span> : null}
              <span className={item.lead ? "text-muted" : "text-foreground"}>{capitalFirst(item.text)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FactLens({ run }: LensProps) {
  const parsed = useMemo(() => parseVerdict(run.answer), [run.answer]);
  const evidence = useMemo(() => parseEvidence(run.answer), [run.answer]);
  if (!parsed) return null;
  return (
    <div className="@container space-y-5">
      <section className="rounded-2xl border border-hairline bg-[#14141b] px-5 py-8">
        <Dial key={parsed.verdict} verdict={parsed.verdict} index={parsed.index} />
      </section>
      {evidence.forIt.length === 0 && evidence.against.length === 0 && evidence.found.length > 0 ? (
        <Side title="What it found" tone="found" items={evidence.found} />
      ) : null}
      {evidence.forIt.length > 0 || evidence.against.length > 0 ? (
        <div className="grid gap-4 @xl:grid-cols-2">
          {evidence.forIt.length > 0 ? <Side title="What speaks for it" tone="for" items={evidence.forIt} /> : null}
          {evidence.against.length > 0 ? <Side title="What speaks against it" tone="against" items={evidence.against} /> : null}
        </div>
      ) : null}
    </div>
  );
}
