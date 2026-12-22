import assert from "node:assert/strict";
import { test } from "node:test";

import { NEUTRAL_LINE, scheduleInfoLines } from "./info";

test("missing info gives the neutral line only", () => {
  assert.deepEqual(scheduleInfoLines(null), [NEUTRAL_LINE]);
  assert.deepEqual(scheduleInfoLines({ runner: "weird" }), [NEUTRAL_LINE]);
});

test("in-process runner says schedules start on their own", () => {
  const [line] = scheduleInfoLines({ runner: "inprocess", checks_every_seconds: 60 });
  assert.equal(line, "Schedules start on their own. The server checks for due schedules every minute.");
});

test("runner off points to Run now", () => {
  assert.match(scheduleInfoLines({ runner: "off" })[0], /Press Run now/);
});

test("runner off never mentions the daily cap, even on the demo", () => {
  const lines = scheduleInfoLines({ runner: "off", demo: true, demo_daily_cap: 3, fired_today: null });
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines.join(" "), /missions a day/);
});

test("demo cap line shows usage only when fired_today is a number", () => {
  const withUse = scheduleInfoLines({ runner: "arq", demo: true, demo_daily_cap: 3, fired_today: 1, checks_every_seconds: 60 });
  assert.equal(withUse.length, 2);
  assert.match(withUse[1], /at most 3 missions a day/);
  assert.match(withUse[1], /Today: 1 of 3 used\./);
  const without = scheduleInfoLines({ runner: "arq", demo: true, demo_daily_cap: 3, fired_today: null });
  assert.doesNotMatch(without[1], /Today:/);
});

import { relevantInfoLine, runnerIsOff } from "./info";

test("only the line that matters is shown", () => {
  assert.match(relevantInfoLine({ runner: "off" }) ?? "", /Run now/);
  assert.match(relevantInfoLine({ runner: "inprocess", demo: true, demo_daily_cap: 10, fired_today: 2 }) ?? "", /at most 10/);
  assert.equal(relevantInfoLine({ runner: "inprocess", checks_every_seconds: 30 }), null);
  assert.equal(relevantInfoLine(null), null);
  assert.equal(runnerIsOff({ runner: "off" }), true);
  assert.equal(runnerIsOff({ runner: "arq" }), false);
  assert.equal(runnerIsOff(null), false);
});
