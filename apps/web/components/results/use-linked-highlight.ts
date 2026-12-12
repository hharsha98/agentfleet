"use client";

// Holds the hover/focus state that links a source card to the step that found
// it. The matching itself is the pure function in source-match.ts.

import { useCallback, useMemo, useState } from "react";

import { highlightFor, matchSourcesToSteps, urlKey, type Hover, type MatchableStep } from "./source-match";

export type LinkedHighlight = {
  /** True when this step should light up. */
  stepActive: (id: number) => boolean;
  /** True when the source with this URL should light up. */
  sourceActive: (url: string) => boolean;
  /** True when this step found at least one of the sources shown. */
  stepHasSources: (id: number) => boolean;
  hoverStep: (id: number | null) => void;
  hoverSource: (url: string | null) => void;
  /** Any step/source pair at all? Used to show the small hint line. */
  anyLinks: boolean;
};

export function useLinkedHighlight(steps: MatchableStep[], sourceUrls: string[]): LinkedHighlight {
  const [hover, setHover] = useState<Hover>(null);

  // Keyed by content so the match is stable between token frames.
  const stepKey = steps.map((s) => `${s.id}:${s.preview?.length ?? 0}`).join("|");
  const urlsKey = sourceUrls.join("|");
  const match = useMemo(
    () => matchSourcesToSteps(steps, sourceUrls),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed by content above
    [stepKey, urlsKey],
  );
  const lit = useMemo(() => highlightFor(match, hover), [match, hover]);

  const hoverStep = useCallback(
    (id: number | null) => setHover(id === null ? null : { kind: "step", id }),
    [],
  );
  const hoverSource = useCallback(
    (url: string | null) => setHover(url === null ? null : { kind: "source", key: urlKey(url) }),
    [],
  );

  return {
    stepActive: (id) => lit.stepIds.has(id),
    sourceActive: (url) => lit.sourceKeys.has(urlKey(url)),
    stepHasSources: (id) => (match.sourcesByStep[id]?.length ?? 0) > 0,
    hoverStep,
    hoverSource,
    anyLinks: Object.keys(match.stepsBySource).length > 0,
  };
}
