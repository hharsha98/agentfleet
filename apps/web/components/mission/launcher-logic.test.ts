import assert from "node:assert/strict";
import { test } from "node:test";

import { GOAL_MAX, clampGoal } from "./launcher-logic";

test("goals are trimmed and never pass the API limit", () => {
  assert.equal(clampGoal("  hi  "), "hi");
  assert.equal(clampGoal("x".repeat(5000)).length, GOAL_MAX);
});
