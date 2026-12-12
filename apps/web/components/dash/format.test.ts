import assert from "node:assert/strict";
import { test } from "node:test";

import {
  compactNumber,
  BUSY_TEXT,
  detailText,
  failureText,
  formatMoney,
  formatUtc,
  limitMessage,
  missionHref,
  parseApiDate,
  rateLimitText,
  relativeTime,
  runIdFrom,
  utcDayKey,
  waitText,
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

test("waitText turns Retry-After seconds into plain words", () => {
  assert.equal(waitText("30"), "less than a minute");
  assert.equal(waitText("720"), "about 12 minutes");
  assert.equal(waitText("61"), "about 2 minutes");
  assert.equal(waitText("3600"), "about 1 hour");
  assert.equal(waitText("7300"), "about 3 hours");
  assert.equal(waitText(null), "");
  assert.equal(waitText("soon"), "");
});

test("rateLimitText says how long to wait when it knows", () => {
  assert.match(rateLimitText("720"), /about 12 minutes/);
  assert.doesNotMatch(rateLimitText(null), /minutes/);
  assert.match(rateLimitText(null), /Try again a little later/);
});

test("failureText: per-visitor limit, plain busy 429, and the 409 cap message", async () => {
  const limit = new Response(JSON.stringify({ detail: "Rate limit exceeded: 10 per 1 hour" }), {
    status: 429,
    headers: { "Retry-After": "720" },
  });
  assert.match(await failureText(limit, "x"), /about 12 minutes/);

  const busy = new Response(JSON.stringify({ detail: "Models are busy" }), { status: 429 });
  assert.equal(await failureText(busy, "x"), BUSY_TEXT);
  assert.equal(await failureText(new Response("nope", { status: 429 }), "x"), BUSY_TEXT);

  const cap = new Response(
    JSON.stringify({ detail: "This public demo already holds 25 schedules, the most it keeps. Delete one first." }),
    { status: 409 },
  );
  assert.match(await failureText(cap, "x"), /already holds 25 schedules/);
  assert.equal(await failureText(new Response("", { status: 500 }), "Could not start"), "Could not start (error 500)");
});

test("limitMessage only answers the per-visitor limit 429", () => {
  assert.match(limitMessage(429, "Rate limit exceeded: 10 per 1 hour", "720") ?? "", /about 12 minutes/);
  assert.equal(limitMessage(429, "Models are busy", "720"), null);
  assert.equal(limitMessage(409, "Rate limit exceeded", "720"), null);
  assert.equal(limitMessage(429, undefined, null), null);
  assert.equal(limitMessage(null, "Rate limit exceeded", null), null);
});
