import assert from "node:assert/strict";
import { test } from "node:test";

import { crowded, dayLabelFor, firstRunText, dialPoints, foldStacks, soonest, stackIndexes, unwrapHand, weekStrip } from "./dial-points";
import { DEFAULT_SENTENCE } from "./cron-sentence";

const BERLIN = "Europe/Berlin";
// Tuesday 22 Dec 2026, 10:00 UTC = 11:00 in Berlin.
const NOW = Date.UTC(2026, 11, 22, 10, 0);

const jobs = [
  { id: "a", name: "Morning news", cron: "0 8 * * 1-5" },
  { id: "b", name: "Monday report", cron: "30 6 * * 1" },
  { id: "c", name: "Every hour", cron: "15 * * * *" },
  { id: "d", name: "Odd one", cron: "0 9,17 * * *" },
];

test("each job sits at its local time of day", () => {
  const pts = dialPoints(jobs.slice(0, 2), NOW, BERLIN, null);
  assert.deepEqual(
    pts.map((p) => [p.name, p.time, p.dayLabel]),
    [
      ["Morning news", "09:00", "Mon to Fri"],
      ["Monday report", "07:30", "Mon"],
    ],
  );
  assert.equal(pts[1].angle, (7.5 / 24) * 360);
});

test("an hourly job is 24 faint ticks, an unknown schedule shows its real times", () => {
  const hourly = dialPoints([jobs[2]], NOW, BERLIN, null);
  assert.equal(hourly.length, 24);
  assert.ok(hourly.every((p) => p.faint));
  const odd = dialPoints([jobs[3]], NOW, BERLIN, null).map((p) => p.time);
  assert.deepEqual([...odd].sort(), ["10:00", "18:00"]);
});

test("a single day shows only the runs of that day, and marks the past", () => {
  const strip = weekStrip(NOW, BERLIN);
  assert.equal(strip.length, 7);
  assert.deepEqual(
    strip.slice(0, 3).map((d) => [d.label, d.number]),
    [["Today", 22], ["Wed", 23], ["Thu", 24]],
  );
  const today = dialPoints(jobs.slice(0, 2), NOW, BERLIN, strip[0]);
  // Tuesday: Morning news only (already done at 09:00), no Monday report.
  assert.deepEqual(today.map((p) => [p.name, p.past]), [["Morning news", true]]);
  const monday = dialPoints(jobs.slice(0, 2), NOW, BERLIN, strip[6]);
  assert.deepEqual(monday.map((p) => p.name).sort(), ["Monday report", "Morning news"]);
});

test("dots close together are stacked in slots", () => {
  const pts = dialPoints(
    [
      { id: "x", name: "X", cron: "0 8 * * *" },
      { id: "y", name: "Y", cron: "5 8 * * *" },
      { id: "z", name: "Z", cron: "0 20 * * *" },
    ],
    NOW,
    BERLIN,
    null,
  );
  assert.deepEqual(stackIndexes(pts), [0, 1, 0]);
});

test("the soonest job is found across the list", () => {
  const next = soonest(jobs.slice(0, 2), NOW);
  assert.equal(next?.job.id, "a");
  assert.equal(next?.at, Date.UTC(2026, 11, 23, 8, 0));
  assert.equal(soonest([], NOW), null);
});

test("day labels", () => {
  assert.equal(dayLabelFor({ ...DEFAULT_SENTENCE, cadence: "weekly", days: [1, 4] }), "Mon & Thu");
  assert.equal(dayLabelFor({ ...DEFAULT_SENTENCE, cadence: "weekly", days: [1, 3, 5] }), "3 days");
  assert.equal(dayLabelFor({ ...DEFAULT_SENTENCE, cadence: "monthly" }), "1st of month");
  assert.equal(dayLabelFor(DEFAULT_SENTENCE), "");
});

test("the hand keeps turning forward over midnight instead of spinning back", () => {
  let state = { last: 350, turns: 0 };
  state = unwrapHand(state, 359.7);
  assert.equal(state.turns, 0);
  state = unwrapHand(state, 0.2); // midnight: 359.7 -> 0.2 is a step of 0.5 degrees
  assert.equal(state.turns, 1);
  assert.equal(state.last + 360 * state.turns, 360.2);
  // a normal tick changes nothing but the angle
  assert.deepEqual(unwrapHand(state, 0.4), { last: 0.4, turns: 1 });
});

test("the first run is worded like the dial words it", () => {
  // Tuesday 22 Dec 2026, 11:00 in Berlin. A job at 08:00 Berlin time is next tomorrow.
  assert.equal(firstRunText("0 7 * * *", NOW, BERLIN), "tomorrow at 08:00");
  assert.equal(firstRunText("30 10 * * *", NOW, BERLIN), "today at 11:30");
  assert.equal(firstRunText("not a cron", NOW, BERLIN), null);
});

test("a day label goes outside only when dots stack beside it", () => {
  const at = (id: string, cron: string) => ({ id, name: id, cron });
  const busy = dialPoints([at("mon", "0 7 * * 1"), at("a", "0 8 * * *"), at("b", "0 8 * * *")], NOW, BERLIN, null);
  const slots = stackIndexes(busy);
  assert.deepEqual(busy.map((p) => p.time), ["08:00", "09:00", "09:00"]);
  assert.equal(crowded(busy, slots, 0), true);
  // On a printed hour (09:00) it stays inside, and so does a lonely one.
  assert.equal(crowded(busy, slots, 1), false);
  const calm = dialPoints([at("mon", "0 7 * * 1"), at("a", "0 8 * * *")], NOW, BERLIN, null);
  assert.equal(crowded(calm, stackIndexes(calm), 0), false);
});

test("many jobs at one time take three places at most, and none is lost", () => {
  const jobsAtEight = Array.from({ length: 6 }, (_, i) => ({ id: `j${i}`, name: `Job ${i}`, cron: "0 8 * * *" }));
  const pts = dialPoints([...jobsAtEight, { id: "late", name: "Late", cron: "0 16 * * *" }], NOW, BERLIN, null);
  const spots = foldStacks(pts, stackIndexes(pts));
  assert.deepEqual(spots.map((s) => [s.p.jobId, s.slot, s.more.length]), [["j0", 0, 0], ["j1", 1, 0], ["j2", 2, 3], ["late", 0, 0]]);
  const three = dialPoints(jobsAtEight.slice(0, 3), NOW, BERLIN, null);
  assert.ok(foldStacks(three, stackIndexes(three)).every((s) => s.more.length === 0));
});
