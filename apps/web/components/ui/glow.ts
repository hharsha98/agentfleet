// The single source of truth for "which glow class does this hue get?"
// (UI-6). The recipes themselves — colour, radius, spread, duration — live
// in app/globals.css as .af-glow-* ; this file only maps a hue onto a class
// name so TSX consumers never hand-roll a shadow again. It replaces two
// previously incompatible conventions for the same idea: hero-orbital.tsx's
// local HUE_GLOW map of arbitrary shadow-[...] strings, and app/page.tsx's
// hard-coded rgba(94,106,210,...) CTA shadows.
//
// Every value below is a STATIC string literal, never a template string.
// The same constraint holds across the app: a class
// name assembled at runtime like `af-glow-${hue}` is invisible to Tailwind's
// JIT scanner at build time. These particular classes are plain CSS rather
// than Tailwind utilities so they would survive scanning anyway, but keeping
// the maps literal means a consumer can freely mix them with real Tailwind
// classes without having to know which is which. Shape deliberately mirrors
// HUE_CLASSES in components/landing/icons.tsx.
import type { Hue } from "@/components/landing/icons";

// The six feature hues plus the one brand accent. `Hue` itself stays
// accent-free (it describes per-feature tinting); glow additionally covers
// the accent, since CTAs and active states glow too.
export type GlowTone = Hue | "accent";

/** Ambient glow — the resting state. Something is present, not active. */
export const HUE_GLOW: Record<GlowTone, string> = {
  blue: "af-glow-blue",
  violet: "af-glow-violet",
  cyan: "af-glow-cyan",
  amber: "af-glow-amber",
  green: "af-glow-green",
  red: "af-glow-red",
  accent: "af-glow-accent",
};

/**
 * Hue carrier with NO resting shadow. Pair with GLOW_HOVER for a glow that
 * exists only under the cursor — the treatment for brand/identity surfaces
 * (wordmark, icon tiles, agent glyphs), which have no state to report and
 * so must not carry a resting halo. Use HUE_GLOW instead when the glow is
 * reporting a state.
 */
export const HUE_TONE: Record<GlowTone, string> = {
  blue: "af-tone-blue",
  violet: "af-tone-violet",
  cyan: "af-tone-cyan",
  amber: "af-tone-amber",
  green: "af-tone-green",
  red: "af-tone-red",
  accent: "af-tone-accent",
};

/**
 * Compose with any HUE_GLOW entry to escalate ambient -> state on hover.
 * Colour-agnostic: the .af-glow-* class publishes its hue as --glow, and
 * this class reads it, so one class covers all seven tones.
 */
export const GLOW_HOVER = "af-glow-hover";

/**
 * Per-page identity tint (UI-7) for HowItWorks (components/explainer.tsx): swaps its
 * shared .af-card's neutral white top-edge highlight for the page's own
 * hue, so a page's panels read as visually distinct from the next page's
 * without touching border-color's siblings (background, shadow). No
 * "accent" entry here — accent is reserved for CTAs/active states/chart
 * fills (see --accent's definition in app/globals.css), not page identity,
 * and every page already has one of these six hues of its own. Recipes live in app/globals.css as .af-card-<hue>; this map only
 * says which class name a given hue gets, same division of labour as
 * HUE_GLOW/HUE_TONE above.
 */
export const HUE_CARD_BORDER: Record<Hue, string> = {
  blue: "af-card-blue",
  violet: "af-card-violet",
  cyan: "af-card-cyan",
  amber: "af-card-amber",
  green: "af-card-green",
  red: "af-card-red",
};
