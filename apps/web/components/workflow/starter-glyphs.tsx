import type { CSSProperties } from "react";

import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import { Icon } from "@/components/landing/icons";

/** A short row of agent tiles joined by small lines: the picture on a starter card. */
export function StarterGlyphs({ slugs }: { slugs: string[] }) {
  return (
    <span className="flex items-center gap-1.5" aria-hidden>
      {slugs.map((slug, i) => {
        const visual = AGENT_VISUALS[slug];
        const hue = visual?.hue ?? hueForSlug(slug);
        return (
          <span key={`${slug}-${i}`} className="flex items-center gap-1.5">
            {i > 0 ? <span className="h-px w-3 bg-white/25" /> : null}
            <span
              className="stage-tile flex h-9 w-9 items-center justify-center"
              style={{ "--node": `var(--hue-${hue})`, borderRadius: 11 } as CSSProperties}
            >
              <span className="h-[18px] w-[18px]" style={{ color: "color-mix(in oklab, var(--node) 55%, white)" }}>
                <Icon name={visual?.icon ?? "bot"} className="block h-full w-full" />
              </span>
            </span>
          </span>
        );
      })}
    </span>
  );
}
