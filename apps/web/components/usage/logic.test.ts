import assert from "node:assert/strict";
import { test } from "node:test";

import {
  barFractions,
  cleanBudgets,
  cleanDaily,
  cleanSummary,
  formatUsd,
  gauge,
  parseLimit,
  previewFit,
  previewMax,
  samplesExcluded,
  shortDate,
} from "./logic";

test("cleanSummary reads the real shape and rejects junk", () => {
  const s = cleanSummary({
    today: { tokens: 1200, cost_usd: 0.0123, messages: 4, unpriced_messages: 1 },
    per_agent: [{ agent_slug: "a", agent_name: "Agent A", tokens: 10, cost_usd: 0.1, messages: 2 }, { nope: 1 }],
    excludes_sample_data: true,
  });
  assert.equal(s?.today.tokens, 1200);
  assert.equal(s?.per_agent.length, 1);
  assert.equal(s?.excludes_sample_data, true);
  assert.equal(cleanSummary(null), null);
  assert.equal(cleanSummary({ per_agent: [] }), null);
  assert.equal(cleanSummary({ today: {} })?.excludes_sample_data, false);
});

test("sample flag: summary top level or any daily item", () => {
  const plain = cleanSummary({ today: {}, per_agent: [] });
  assert.equal(samplesExcluded(plain, []), false);
  assert.equal(
    samplesExcluded(plain, cleanDaily([{ date: "2026-12-01", tokens: 1, cost_usd: 0, excludes_sample_data: true }])),
    true,
  );
  assert.equal(samplesExcluded(cleanSummary({ today: {}, excludes_sample_data: true }), []), true);
  assert.equal(samplesExcluded(null, []), false);
});

test("cleanDaily and cleanBudgets tolerate missing fields", () => {
  assert.deepEqual(cleanDaily([{ date: "2026-12-01" }, null]), [
    { date: "2026-12-01", tokens: 0, cost_usd: 0, excludes_sample_data: false },
  ]);
  const b = cleanBudgets([{ id: "1", agent_id: null, daily_token_limit: 100 }]);
  assert.equal(b[0].daily_usd_limit, null);
  assert.equal(b[0].daily_token_limit, 100);
});

test("gauge: no cap is not zero, thresholds are honest", () => {
  assert.equal(gauge(50, null), null);
  assert.equal(gauge(50, 100)?.state, "ok");
  assert.equal(gauge(85, 100)?.state, "warn");
  assert.equal(gauge(100, 100)?.state, "over");
  assert.equal(gauge(150, 100)?.fraction, 1);
  assert.equal(gauge(150, 100)?.percent, 150);
  assert.equal(gauge(0, 100)?.percent, 0);
  assert.equal(gauge(0, 0)?.state, "over");
});

test("parseLimit", () => {
  assert.deepEqual(parseLimit("", "tokens"), { ok: true, value: null });
  assert.deepEqual(parseLimit("50,000", "tokens"), { ok: true, value: 50000 });
  assert.equal(parseLimit("1.5", "tokens").ok, false);
  assert.deepEqual(parseLimit("$1.50", "usd"), { ok: true, value: 1.5 });
  assert.equal(parseLimit("abc", "usd").ok, false);
  assert.equal(parseLimit("-3", "usd").ok, false);
});

test("barFractions and shortDate", () => {
  assert.deepEqual(barFractions([0, 0]), [0, 0]);
  assert.deepEqual(barFractions([50, 100, 0]), [0.5, 1, 0]);
  assert.equal(shortDate("2026-12-05"), "Dec 5");
  assert.equal(shortDate("weird"), "weird");
});

test("formatUsd shows a true zero as $0.00 and keeps decimals otherwise", () => {
  assert.equal(formatUsd(0), "$0.00");
  assert.equal(formatUsd(0.0123), "$0.0123");
  assert.equal(formatUsd(0.00001234), "$0.000012");
});

test("previewMax and previewFit use only today's real use", () => {
  assert.equal(previewMax(0), 1000);
  assert.equal(previewMax(1200), 3000);
  assert.deepEqual(previewFit(1200, 800), { fits: 800, over: 400 });
  assert.deepEqual(previewFit(1200, 5000), { fits: 1200, over: 0 });
  assert.deepEqual(previewFit(0, 500), { fits: 0, over: 0 });
});
