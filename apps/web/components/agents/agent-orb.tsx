"use client";

// The agent's glowing tile: the same lit tile the stage uses, with the agent's
// own icon (built-ins) or its generated dot picture (everyone else).

import type { CSSProperties } from "react";

import { AGENT_VISUALS, AgentGlyph, hueForSlug } from "@/components/agent-visual";
import type { Hue } from "@/components/landing/icons";

export function hueOf(slug: string): Hue {
  return AGENT_VISUALS[slug]?.hue ?? hueForSlug(slug);
}

export function AgentOrb({
  slug,
  name,
  size = 56,
  className = "",
}: {
  slug: string;
  name: string;
  size?: number;
  className?: string;
}) {
  const hue = hueOf(slug);
  const style: CSSProperties = {
    width: size,
    height: size,
    borderRadius: Math.round(size * 0.28),
    ["--node" as string]: `var(--hue-${hue})`,
  };
  const glyph = Math.round(size * 0.5);
  return (
    <span aria-hidden className={`stage-tile inline-flex shrink-0 items-center justify-center ${className}`} style={style}>
      <span
        style={{ width: glyph, height: glyph }}
        className="block text-[color-mix(in_oklab,var(--node)_55%,white)] [&>svg]:h-full! [&>svg]:w-full! [&>svg]:text-inherit!"
      >
        <AgentGlyph slug={slug} name={name} size="xs" />
      </span>
    </span>
  );
}
