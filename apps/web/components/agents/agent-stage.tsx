"use client";

// One agent in the middle of a stage, its real tools around it. Used by the
// spotlight (a real agent) and by the workshop preview (an agent being built).
// Nothing here pulses: no tool is "working" while you only look at the agent.

import { useEffect, useMemo, useRef, useState } from "react";

import { AGENT_VISUALS } from "@/components/agent-visual";
import type { IconName } from "@/components/landing/icons";
import { orbit, Stage, type StageLink, type StageNode } from "@/components/room";

import { toolWordsFor } from "./agent-copy";
import { AgentOrb } from "./agent-orb";

export type StageMcp = { name: string };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function AgentStage({
  slug,
  name,
  summary,
  tools,
  mcp = [],
  height,
  justAttached,
  emptyCaption,
  footer,
  hint,
}: {
  slug: string;
  name: string;
  /** Shown in the caption bar when nothing is pointed at. */
  summary: string;
  tools: string[];
  mcp?: StageMcp[];
  height?: string;
  /** A tool that was switched on a moment ago: its link carries a light once. */
  justAttached?: string | null;
  emptyCaption?: string;
  footer?: React.ReactNode;
  /** Replaces the resting caption, for example a first-visit hint. */
  hint?: string;
}) {
  const [ref, width] = useWidth();
  const builtin = slug in AGENT_VISUALS;

  const { nodes, links } = useMemo(() => {
    const items: { id: string; label: string; icon: IconName; caption: string; badge?: string }[] = [
      ...tools.map((t) => {
        const w = toolWordsFor(t);
        return { id: `tool:${t}`, label: w.label, icon: w.icon, caption: `${w.label}: ${w.promise}` };
      }),
      ...mcp.map((s, i) => ({
        id: `mcp:${i}`,
        label: s.name.trim() || "Connected server",
        icon: "plug" as IconName,
        caption: `${s.name.trim() || "A connected server"}: gives ${name} extra tools from outside.`,
      })),
    ];
    // Tiles stand on the lower and side arcs so the label of the agent stays clear.
    // With one tool the two stand side by side.
    const pair = items.length === 1;
    const spots = pair ? [{ x: 70, y: 44 }] : orbit(items.length, { cx: 50, cy: 44, rx: 37, ry: 25, startDeg: items.length === 2 ? 180 : -120 });
    const hub: StageNode = {
      id: "agent",
      label: name,
      agentSlug: slug,
      x: pair ? 30 : 50,
      y: 44,
      size: "lg",
      caption: summary,
    };
    const toolNodes: StageNode[] = items.map((it, i) => ({
      id: it.id,
      label: it.label,
      icon: it.icon,
      hue: undefined,
      x: spots[i].x,
      y: spots[i].y,
      size: "sm",
      caption: it.caption,
    }));
    const ls: StageLink[] = items.map((it) => ({
      from: "agent",
      to: it.id,
      state: justAttached && it.id === `tool:${justAttached}` ? "active" : "idle",
    }));
    return { nodes: [hub, ...toolNodes], links: ls };
  }, [tools, mcp, name, slug, summary, justAttached]);

  // The hub tile is 78px wide, or 54px once the stage is narrow (see <Stage>).
  const hubSize = width > 0 && width < 560 ? 54 : 78;
  const caption = tools.length + mcp.length === 0 ? (emptyCaption ?? `${name} answers from its own knowledge. It has no tools.`) : summary;

  return (
    <div ref={ref}>
      <Stage
        key={slug}
        nodes={nodes}
        links={links}
        ariaLabel={`${name} and the tools it can use`}
        caption={hint ?? caption}
        height={height}
        rings={2}
        footer={footer}
      >
        {builtin ? null : (
          // Everyone's own agents wear their generated dot picture, as everywhere else in the app.
          <div
            aria-hidden
            className="pointer-events-none absolute top-[44%] z-[3] -translate-x-1/2 -translate-y-1/2"
            style={{ left: tools.length + mcp.length === 1 ? "30%" : "50%" }}
          >
            <AgentOrb slug={slug} name={name} size={hubSize} />
          </div>
        )}
      </Stage>
    </div>
  );
}
