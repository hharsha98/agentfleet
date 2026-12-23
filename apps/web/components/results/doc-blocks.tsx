"use client";

// The two things a written answer can hold besides text: a code block (with
// its language, a copy button and a line-wrap switch) and a chart (a fenced
// vega-lite block, drawn from its JSON). A chart whose JSON is not complete
// yet (the answer is still streaming) simply stays a code block until it is.

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

import { CopyButton } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { readyChart } from "@/lib/chart-spec";
import { Icon } from "@/components/landing/icons";

// The drawing code (a graph library) is loaded only when a diagram really shows up.
const MermaidDiagram = dynamic(() => import("@/components/lenses/diagram").then((m) => m.MermaidDiagram), {
  ssr: false,
  loading: () => <p className="my-5 text-sm text-muted">Drawing the diagram</p>,
});

/** A mermaid block drawn as a diagram, with its code one click away. */
export function MermaidBlock({ source }: { source: string }) {
  return (
    <div className="my-6">
      <MermaidDiagram source={source} />
      <details className="group mt-2">
        <summary className="kit-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:text-foreground">
          <Icon name="chevron-down" className="h-4 w-4 transition-transform group-open:rotate-180" />
          Show the diagram code
        </summary>
        <CodeBlock lang="mermaid" code={source} />
      </details>
    </div>
  );
}

/** Stands in for a drawing or chart whose code is still being written: a fixed height, so nothing jumps. */
export function OnItsWay({ what, lines }: { what: "drawing" | "chart"; lines: number }) {
  return (
    <div
      role="status"
      className="my-6 flex h-40 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-hairline bg-white/[0.02] px-4 text-center"
    >
      <p className="text-[15px] text-foreground/90">The {what} is on its way</p>
      <p className="text-[13px] text-muted">{lines === 1 ? "1 line so far" : `${lines} lines so far`}</p>
    </div>
  );
}

/** Stands where a drawing, a chart or a query would be when the same thing already sits above. */
export function ShownAbove({ what, anchorId }: { what: string; anchorId: string }) {
  return (
    <p className="my-4 text-[15px] text-muted">
      {what}{" "}
      <button
        type="button"
        className="kit-focus text-accent underline underline-offset-2 hover:opacity-80"
        onClick={() => {
          const el = document.getElementById(anchorId);
          const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          el?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
        }}
      >
        above
      </button>
      .
    </p>
  );
}

export function CodeBlock({ lang, code }: { lang?: string; code: string }) {
  const [wrap, setWrap] = useState(false);
  return (
    <figure className="my-5 overflow-hidden rounded-xl border border-hairline bg-[#0d0d12]">
      <figcaption className="flex items-center justify-between gap-2 border-b border-hairline px-3 py-1.5">
        <span className="font-mono text-[12px] text-muted">{lang || "text"}</span>
        <span className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={wrap}
            onClick={() => setWrap((v) => !v)}
            className={cx(
              "kit-t kit-focus min-h-8 rounded-lg px-2.5 text-[13px] hover:text-foreground",
              wrap ? "bg-white/[0.08] text-foreground" : "text-muted",
            )}
          >
            Wrap lines
          </button>
          <CopyButton text={code} label="Copy" variant="ghost" className="min-w-[5.5rem]" />
        </span>
      </figcaption>
      <pre
        tabIndex={0}
        className={cx(
          "m-0 overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-foreground/95",
          wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
        )}
      >
        <code>{code}</code>
      </pre>
    </figure>
  );
}

function Chart({ spec, source }: { spec: object; source: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let finalize: (() => void) | null = null;
    (async () => {
      try {
        // Loaded only when a chart really appears, so the library stays out of the main bundle.
        const embed = (await import("vega-embed")).default;
        if (cancelled || !ref.current) return;
        const result = await embed(ref.current, spec, { actions: false, mode: "vega-lite" });
        finalize = () => result.view.finalize();
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      finalize?.();
    };
    // The source text is the stable key; `spec` is parsed from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  if (failed) return <CodeBlock lang="vega-lite" code={source} />;
  return (
    <figure className="my-5 overflow-x-auto rounded-xl border border-hairline bg-[#0d0d12] p-4">
      <div ref={ref} className="min-h-[200px] w-full" role="img" aria-label="Chart drawn from the answer's data" />
    </figure>
  );
}

export function ChartBlock({ source }: { source: string }) {
  const spec = readyChart(source);
  if (!spec) return <CodeBlock lang="vega-lite" code={source} />;
  return <Chart spec={spec} source={source} />;
}
