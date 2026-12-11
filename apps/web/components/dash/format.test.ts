import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compactNumber,
  detailText,
  formatMoney,
  formatUtc,
  missionHref,
  parseApiDate,
  relativeTime,
  runIdFrom,
  utcDayKey,
} from "./format";

test("parseApiDate treats a zone-less timestamp as UTC", () => {
  assert.equal(parseApiDate("2026-12-12T08:30:00")?.toISOString(), "2026-12-12T08:30:00.000Z");
  assert.equal(parseApiDate("2026-12-12T08:30:00Z")?.toISOString(), "2026-12-12T08:30:00.000Z");
  assert.equal(parseApiDate("2026-12-12T10:30:00+02:00")?.toISOString(), "2026-12-12T08:30:00.000Z");
  assert.equal(parseApiDate(null), null);
  assert.equal(parseApiDate("nonsense"), null);
});

test("relativeTime reads naturally in both directions", () => {
  const now = new Date("2026-12-11T12:00:00Z");
  assert.equal(relativeTime(new Date("2026-12-13T12:00:00Z"), now), "in 2 days");
  assert.equal(relativeTime(new Date("2026-12-11T13:05:00Z"), now), "in 1 hour");
  assert.equal(relativeTime(new Date("2026-12-11T12:12:00Z"), now), "in 12 minutes");
  assert.equal(relativeTime(new Date("2026-12-11T12:00:20Z"), now), "in less than a minute");
  assert.equal(relativeTime(new Date("2026-12-11T09:00:00Z"), now), "3 hours ago");
  assert.equal(relativeTime(new Date("2026-12-11T11:59:50Z"), now), "just now");
});

test("formatUtc and utcDayKey use UTC fields", () => {
  const d = new Date("2026-12-12T08:30:00Z");
  assert.equal(formatUtc(d), "Sat 12 Dec, 08:30 UTC");
  assert.equal(utcDayKey(new Date("2026-12-11T23:59:59Z")), "2026-12-11");
});

test("detailText handles strings, objects and lists", () => {
  assert.equal(detailText("plain", "x"), "plain");
  assert.equal(detailText({ code: "already_installed", message: "Already here." }, "x"), "Already here.");
  assert.equal(detailText([{ msg: "too long" }, { msg: "bad" }], "x"), "too long. bad");
  assert.equal(detailText(undefined, "fallback"), "fallback");
  assert.equal(detailText({}, "fallback"), "fallback");
});

test("runIdFrom and missionHref", () => {
  assert.equal(runIdFrom({ run_id: "abc" }), "abc");
  assert.equal(runIdFrom({}), null);
  assert.equal(runIdFrom(null), null);
  assert.equal(missionHref("a b"), "/missions?run=a%20b");
});

test("number formatting", () => {
  assert.equal(compactNumber(1234), "1,234");
  assert.equal(compactNumber(12_400), "12k");
  assert.equal(compactNumber(2_500_000), "2.5M");
  assert.equal(formatMoney(0), "$0.00");
  assert.equal(formatMoney(0.00123), "$0.0012");
  assert.equal(formatMoney(1.5), "$1.50");
});
