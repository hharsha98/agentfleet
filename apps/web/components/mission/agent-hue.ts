import { AGENT_VISUALS, hueForSlug } from "@/components/agent-visual";
import type { Hue } from "@/components/landing/icons";

/** The colour an agent wears everywhere: its own tile hue. */
export function agentHue(slug: string): Hue {
  return AGENT_VISUALS[slug]?.hue ?? hueForSlug(slug);
}
