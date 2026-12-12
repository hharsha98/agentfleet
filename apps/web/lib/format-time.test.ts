import assert from "node:assert/strict";
import test from "node:test";

import { formatLocalTime, parseZonedMs } from "./format-time";

test("shows the zone abbreviation for UTC and a US zone", () => {
  assert.equal(formatLocalTime("2026-12-09T21:24:04Z", "UTC"), "9 Dec, 21:24 UTC");
  assert.equal(formatLocalTime("2026-12-09T21:24:04Z", "America/New_York"), "9 Dec, 16:24 EST");
});

test("moves to the next day in a zone ahead of UTC", () => {
  assert.equal(formatLocalTime("2026-12-09T21:24:04Z", "Asia/Kolkata"), "10 Dec, 02:54 GMT+5:30");
});

test("a timestamp with no offset is read as UTC", () => {
  assert.equal(formatLocalTime("2026-12-09T21:24:04", "UTC"), "9 Dec, 21:24 UTC");
  assert.equal(formatLocalTime("2026-12-09T21:24:04.685387", "UTC"), "9 Dec, 21:24 UTC");
  assert.equal(parseZonedMs("2026-12-09T21:24:04"), parseZonedMs("2026-12-09T21:24:04Z"));
});

test("an explicit offset is respected", () => {
  assert.equal(formatLocalTime("2026-12-09T22:24:04+01:00", "UTC"), "9 Dec, 21:24 UTC");
});

test("midnight prints as 00, not 24", () => {
  assert.equal(formatLocalTime("2026-12-10T00:05:00Z", "UTC"), "10 Dec, 00:05 UTC");
});

test("unusable input gives an empty string", () => {
  assert.equal(formatLocalTime(null), "");
  assert.equal(formatLocalTime(""), "");
  assert.equal(formatLocalTime("not a date"), "");
});

test("without a zone argument it still ends in some zone label", () => {
  assert.match(formatLocalTime("2026-12-09T21:24:04Z"), /^\d{1,2} \w{3}, \d{2}:\d{2} \S+/);
});
