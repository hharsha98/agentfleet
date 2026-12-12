import assert from "node:assert/strict";
import { test } from "node:test";

import { cleanUsage, compareRows, formatLatency, isFreeModel, modelLabel, modelProvider, wordCount } from "./compare";

const usage = (latency_ms: number, tokens_in: number, tokens_out: number, cost_usd: number) => ({
  latency_ms,
  tokens_in,
  tokens_out,
  cost_usd,
});

test("wordCount and formatLatency", () => {
  assert.equal(wordCount("  hello   brave new world "), 4);
  assert.equal(wordCount(""), 0);
  assert.equal(formatLatency(850), "850 ms");
  assert.equal(formatLatency(2400), "2.4 s");
});

test("model names are plain, free only with an explicit suffix", () => {
  assert.equal(modelLabel("cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast"), "Llama 3.3 70b instruct fp8 fast");
  assert.equal(modelLabel("openrouter/nvidia/nemotron-3.5-lightning:free"), "Nemotron 3.5 lightning");
  assert.equal(isFreeModel("openrouter/nvidia/nemotron-3.5-lightning:free"), true);
  assert.equal(isFreeModel("gpt-4o-mini"), false);
  assert.equal(modelProvider("openrouter/x/y"), "openrouter");
  assert.equal(modelProvider("gpt-4o-mini"), "");
});

test("cleanUsage tolerates junk", () => {
  assert.equal(cleanUsage(null), null);
  assert.deepEqual(cleanUsage({ tokens_in: 5, cost_usd: "x" }), { tokens_in: 5, tokens_out: 0, cost_usd: 0, latency_ms: 0 });
});

test("compareRows: lower wins, bars scale to the larger side", () => {
  const rows = compareRows(
    { usage: usage(1000, 10, 40, 0.002), output: "one two three" },
    { usage: usage(2000, 10, 90, 0.001), output: "one two three four five six" },
  );
  const [speed, tokens, cost, words] = rows;
  assert.equal(speed.leader, "a");
  assert.equal(speed.aFrac, 0.5);
  assert.equal(speed.bFrac, 1);
  assert.equal(speed.note, "A is 2.0x faster");
  assert.equal(tokens.leader, "a");
  assert.equal(cost.leader, "b");
  assert.equal(cost.note, "B is 2.0x cheaper");
  assert.equal(words.leader, "none");
  assert.equal(words.note, "B wrote 3 more words");
});

test("compareRows: ties and zeros do not break", () => {
  const rows = compareRows(
    { usage: usage(500, 1, 1, 0), output: "" },
    { usage: usage(500, 1, 1, 0), output: "" },
  );
  assert.equal(rows[0].leader, "tie");
  assert.equal(rows[2].aFrac, 0);
  assert.equal(rows[2].bFrac, 0);
  assert.equal(rows[2].note, "Same cost");
  assert.equal(rows[3].note, "Same length");
});
