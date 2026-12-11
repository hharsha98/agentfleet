import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_DRAFT, buildCron, deriveName, describeCron, describeDraft, validateCustom } from "./cron";

test("buildCron from friendly choices", () => {
  assert.equal(buildCron(DEFAULT_DRAFT), "0 9 * * *");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, frequency: "hourly", minute: 15 }), "15 * * * *");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, frequency: "weekdays", hour: 8, minute: 30 }), "30 8 * * 1-5");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, frequency: "weekly", days: [5, 1, 1] }), "0 9 * * 1,5");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, frequency: "weekly", days: [] }), "0 9 * * 1");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, frequency: "custom", custom: "  0   7 * * 1 " }), "0 7 * * 1");
  assert.equal(buildCron({ ...DEFAULT_DRAFT, hour: 99, minute: -4 }), "0 23 * * *");
});

test("describeCron gives plain sentences", () => {
  assert.equal(describeCron("30 8 * * 1-5"), "Runs every weekday at 08:30 UTC");
  assert.equal(describeCron("0 9 * * *"), "Runs every day at 09:00 UTC");
  assert.equal(describeCron("0 7 * * 1"), "Runs every Monday at 07:00 UTC");
  assert.equal(describeCron("0 7 * * 1,3,5"), "Runs every Monday, Wednesday and Friday at 07:00 UTC");
  assert.equal(describeCron("0 7 * * 0,6"), "Runs every weekend day at 07:00 UTC");
  assert.equal(describeCron("0 * * * *"), "Runs every hour, on the hour (UTC)");
  assert.equal(describeCron("15 * * * *"), "Runs every hour at 15 minutes past (UTC)");
  assert.equal(describeCron("*/10 * * * *"), "Runs every 10 minutes");
  assert.equal(describeCron("0 9 1 * *"), "Runs on a custom schedule (UTC): 0 9 1 * *");
  assert.equal(describeCron("nonsense"), "Runs on a custom schedule (UTC)");
});

test("validateCustom wants five parts", () => {
  assert.equal(validateCustom("0 9 * * *"), null);
  assert.notEqual(validateCustom("0 9 * *"), null);
  assert.notEqual(validateCustom(""), null);
  assert.notEqual(validateCustom("0 9 * * $"), null);
});

test("describeDraft handles an empty custom field", () => {
  assert.match(describeDraft({ ...DEFAULT_DRAFT, frequency: "custom" }), /Type a cron/);
  assert.equal(describeDraft(DEFAULT_DRAFT), "Runs every day at 09:00 UTC");
});

test("deriveName shortens long goals at a word", () => {
  assert.equal(deriveName(""), "Automation");
  assert.equal(deriveName("Short goal"), "Short goal");
  const long = deriveName("Summarize the most important AI news for me every single morning please");
  assert.ok(long.length <= 52);
  assert.ok(long.endsWith("..."));
});
