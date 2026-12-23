// Small helpers for the guided mission launcher (no React, no DOM), so they can
// be unit tested with `npx tsx --test components/mission/launcher-logic.test.ts`.
// POST /api/v1/runs takes only `{goal}`, so the goal text IS the whole request.

/** The API rejects goals longer than this (see launchErrorMessage's 422). */
export const GOAL_MAX = 2000;

export function clampGoal(goal: string): string {
  const text = goal.trim();
  return text.length > GOAL_MAX ? text.slice(0, GOAL_MAX) : text;
}
