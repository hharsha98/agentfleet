import assert from "node:assert/strict";
import { test } from "node:test";

import {
  dayFractions,
  daySentence,
  gauge,
  gaugeWords,
  lastDays,
  monthlyCost,
  moreQuestions,
  parsePrice,
  priceText,
  rankAgents,
  sumDays,
} from "./logic";

test("about how many more questions fit under the cap", () => {
  assert.equal(moreQuestions(0, 1000, 0), null);
  assert.equal(moreQuestions(500, null, 5), null);
  assert.equal(moreQuestions(1000, 1000, 5), 0);
  assert.equal(moreQuestions(900, 1000, 3), 1);
  assert.equal(moreQuestions(40_000, 200_000, 100), 400);
  assert.equal(moreQuestions(100_000, 200_000, 100), 100);
  assert.equal(moreQuestions(147_019, 200_000, 300), 100);
});

test("the gauge speaks in plain sentences", () => {
  const reset = "It starts again at midnight UTC.";
  assert.match(gaugeWords(null, null, 0, reset).headline, /Nothing used/);
  assert.match(gaugeWords(null, null, 50, reset).headline, /No daily limit/);
  assert.equal(gaugeWords(gauge(100, 1000), 40, 100, reset).headline, "Plenty left");
  assert.match(gaugeWords(gauge(100, 1000), 40, 100, reset).detail, /About 40 more questions/);
  assert.equal(gaugeWords(gauge(900, 1000), 2, 900, reset).headline, "Close to the daily limit");
  assert.equal(gaugeWords(gauge(1000, 1000), 0, 1000, reset).headline, "The daily limit is reached");
});

test("the chart shows the last days, oldest first", () => {
  const rows = lastDays(
    [
      { date: "2026-12-03", tokens: 5, cost_usd: 0, excludes_sample_data: false },
      { date: "2026-12-01", tokens: 10, cost_usd: 0.5, excludes_sample_data: false },
      { date: "2026-12-02", tokens: 0, cost_usd: 0, excludes_sample_data: false },
    ],
    2,
  );
  assert.deepEqual(rows.map((r) => r.date), ["2026-12-02", "2026-12-03"]);
  assert.deepEqual(dayFractions(rows, "tokens"), [0, 1]);
  assert.equal(daySentence(rows[1], "tokens"), "Dec 3: 5 tokens");
  assert.equal(daySentence(rows[1], "cost"), "Dec 3: not priced");
  assert.deepEqual(sumDays(rows), { tokens: 5, cost_usd: 0, busyDays: 1 });
});

test("the cost calculator does the sums for a 30 day month", () => {
  assert.equal(monthlyCost(100, 1000, 3), 9);
  assert.equal(monthlyCost(0, 1000, 3), 0);
  assert.equal(monthlyCost(-1, 1000, 3), 0);
  assert.equal(priceText(0), "$0");
  assert.equal(priceText(0.456), "$0.46");
  assert.equal(priceText(9), "$9");
  assert.equal(priceText(1234.6), "$1,235");
  assert.equal(parsePrice("$3.5"), 3.5);
  assert.equal(parsePrice("abc"), null);
  assert.equal(parsePrice("5000"), null);
});

test("agents are ranked with their share", () => {
  const r = rankAgents([
    { agent_slug: "a", agent_name: "A", tokens: 25, cost_usd: 0, messages: 1 },
    { agent_slug: "b", agent_name: "B", tokens: 75, cost_usd: 0, messages: 2 },
  ]);
  assert.equal(r[0].agent_slug, "b");
  assert.equal(r[0].share, 0.75);
  assert.equal(rankAgents([{ agent_slug: "z", agent_name: "Z", tokens: 0, cost_usd: 0, messages: 0 }])[0].share, 0);
});
