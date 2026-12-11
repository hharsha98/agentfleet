import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { HUE_CLASSES } from "@/components/landing/icons";

import { agentDisplayName } from "./format";
import {
  MINI_NODE_H,
  MINI_NODE_W,
  layoutMiniGraph,
  type MiniInputEdge,
  type MiniInputNode,
} from "./mini-graph-logic";

/**
 * A small, still picture of a workflow: one box per step in the column of its
 * wave, one curve per "waits for" link, an amber dot on steps that need
 * approval. It is decoration for a card that already says the same in words,
 * so it is hidden from screen readers (the card carries the text version).
 */
export function MiniGraph({
  nodes,
  edges,
  className = "",
}: {
  nodes: MiniInputNode[];
  edges: MiniInputEdge[];
  className?: string;
}) {
  const g = layoutMiniGraph(nodes, edges);
  if (g.nodes.length === 0) {
    return (
      <div
        aria-hidden
        className={`flex h-24 items-center justify-center rounded-lg border border-dashed border-hairline text-xs text-muted ${className}`}
      >
        No steps yet
      </div>
    );
  }
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${g.width} ${g.height}`}
      preserveAspectRatio="xMidYMid meet"
      className={`h-24 w-full ${className}`}
    >
      {g.edges.map((e) => (
        <path
          key={e.key}
          d={e.d}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.25}
          className="text-muted"
          strokeOpacity={0.7}
        />
      ))}
      {g.nodes.map((n) => {
        const hue = AGENT_VISUALS[n.slug]?.hue ?? hueForSlug(n.slug || n.id);
        return (
          <g key={n.id} className={HUE_CLASSES[hue].icon}>
            <title>{n.slug ? agentDisplayName(n.slug) : "Step"}</title>
            <rect
              x={n.x}
              y={n.y}
              width={MINI_NODE_W}
              height={MINI_NODE_H}
              rx={4}
              fill="currentColor"
              fillOpacity={0.16}
              stroke="currentColor"
              strokeOpacity={0.75}
              strokeWidth={1}
            />
            <circle cx={n.x + 9} cy={n.y + MINI_NODE_H / 2} r={2.5} fill="currentColor" />
            <rect
              x={n.x + 16}
              y={n.y + MINI_NODE_H / 2 - 1}
              width={12}
              height={2}
              rx={1}
              fill="currentColor"
              fillOpacity={0.55}
            />
            {n.needsApproval ? (
              <circle
                cx={n.x + MINI_NODE_W}
                cy={n.y}
                r={3.5}
                className="fill-hue-amber"
                stroke="var(--surface-1)"
                strokeWidth={1.5}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
