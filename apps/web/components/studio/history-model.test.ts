import assert from "node:assert/strict";
import test from "node:test";

import { filterGroups, groupHistory, historyTitle, shortTitle, type HistoryItem } from "./history-model";

test("a long prompt is cut at a word, never in the middle of one", () => {
  const long = "Design the architecture for an AI support chat inside an EV charging app with 200,000 users and a diagram";
  const t = shortTitle(long);
  assert.ok(t.length <= 61, t);
  assert.ok(t.endsWith("…"));
  assert.ok(!t.includes("  "));
  assert.ok(long.startsWith(t.slice(0, -1)), t);
  assert.equal(shortTitle("Short one"), "Short one");
});

test("the demo marker is dropped and an empty title is friendly", () => {
  assert.equal(historyTitle({ preview: "[demo] Sales by region" }), "Sales by region");
  assert.equal(historyTitle({}), "Untitled run");
});

const items: HistoryItem[] = [
  { id: "1", preview: "Sales by region", answered: false, created_at: "2026-12-22T10:00:00Z" },
  { id: "2", preview: "sales by region.", answered: true, created_at: "2026-12-22T09:00:00Z" },
  { id: "3", preview: "Best month", answered: true, created_at: "2026-12-21T09:00:00Z" },
  { id: "4", preview: "Sales by region", answered: true, created_at: "2026-12-20T09:00:00Z" },
];

test("the same question in different spellings is one row that says how often it ran", () => {
  const groups = groupHistory(items);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].count, 3);
  assert.equal(groups[0].open.id, "2");
  assert.equal(groups[0].answered, true);
  assert.equal(groups[1].title, "Best month");
});

test("search matches words anywhere in the title and ignores case", () => {
  const groups = groupHistory(items);
  assert.equal(filterGroups(groups, "MONTH").length, 1);
  assert.equal(filterGroups(groups, "  ").length, 2);
  assert.equal(filterGroups(groups, "zebra").length, 0);
});
