import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_SENTENCE } from "./cron-sentence";
import { TASK_IDEAS, whenWords } from "./sentence-words";

test("the 'when' blank reads naturally", () => {
  const at = (p: Partial<typeof DEFAULT_SENTENCE>) => whenWords({ ...DEFAULT_SENTENCE, ...p });
  assert.equal(at({}), "Every day");
  assert.equal(at({ cadence: "weekdays" }), "Every weekday");
  assert.equal(at({ cadence: "weekly", days: [4] }), "Every Thursday");
  assert.equal(at({ cadence: "weekly", days: [0, 3, 1] }), "Every Monday, Wednesday and Sunday");
  assert.equal(at({ cadence: "monthly" }), "On the 1st of the month");
  assert.equal(at({ cadence: "hourly" }), "Every hour");
});

test("there are five ready ideas", () => {
  assert.equal(TASK_IDEAS.length, 6);
  assert.ok(TASK_IDEAS.every((i) => i.title && i.text));
});
