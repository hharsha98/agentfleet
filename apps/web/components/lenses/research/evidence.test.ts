import assert from "node:assert/strict";
import test from "node:test";

import type { Source } from "@/components/studio/tool-meta";

import { DEFAULT_ITEMS, arrange, bestFirst, checkPage, composeResearchRequest, groupByDomain, kindFor, markUsed, summary } from "./evidence";

const src = (url: string, domain: string): Source => ({ url, domain, youtube: false });

test("a source is used when its link is in the answer, however it is spelled", () => {
  const list = [
    src("https://www.nature.com/articles/a1", "nature.com"),
    src("https://example.org/page/", "example.org"),
    src("https://other.com/x", "other.com"),
  ];
  const marked = markUsed(list, "See https://nature.com/articles/a1 and [here](https://example.org/page).");
  assert.deepEqual(marked.map((s) => s.used), [true, true, false]);
  assert.equal(summary(marked), "Found 3 sources, used 2");
  assert.equal(summary(marked.slice(0, 1)), "Found 1 source, used 1");
});

test("groups keep first-seen order", () => {
  const marked = markUsed([src("https://a.com/1", "a.com"), src("https://b.com/1", "b.com"), src("https://a.com/2", "a.com")], "");
  const groups = groupByDomain(marked);
  assert.deepEqual(groups.map((g) => [g.domain, g.sources.length]), [["a.com", 2], ["b.com", 1]]);
});

test("pages are checked", () => {
  assert.deepEqual(checkPage("example.com/pricing"), { ok: true, url: "https://example.com/pricing" });
  assert.equal(checkPage("not a url").ok, false);
  assert.equal(checkPage("ftp://example.com").ok, false);
  assert.equal(checkPage("localhost").ok, false);
});

test("the request carries every choice and at most three items", () => {
  const text = composeResearchRequest("market-intelligence", {
    question: "Who is cheaper?",
    output: "table",
    depth: "thorough",
    recency: "month",
    items: ["A", "B", "C", "D"],
  });
  assert.match(text, /Companies: A, B, C\./);
  assert.ok(!text.includes("D."));
  assert.match(text, /comparison table/);
  assert.match(text, /at least eight/);
  assert.match(text, /last 30 days/);
  const plain = composeResearchRequest("deep-research", { question: " ", output: "short", depth: "normal", recency: "any", items: ["X"] });
  assert.ok(!plain.includes("Companies"));
  assert.match(plain, /solid-state/);
});

test("kinds per agent", () => {
  assert.equal(kindFor("competitor-monitor"), "companies");
  assert.equal(kindFor("web-navigator"), "pages");
  assert.equal(kindFor("patent-scout"), "plain");
  assert.ok(DEFAULT_ITEMS.companies.length > 0);
});

test("best first, and only sites with three sources or more get a group", () => {
  const list = markUsed(
    [
      src("https://a.com/1", "a.com"),
      { ...src("https://b.com/1", "b.com"), snippet: "a passage" },
      src("https://c.com/1", "c.com"),
      src("https://c.com/2", "c.com"),
      src("https://c.com/3", "c.com"),
    ],
    "https://a.com/1",
  );
  assert.deepEqual(bestFirst(list).map((s) => s.url), ["https://a.com/1", "https://b.com/1", "https://c.com/1", "https://c.com/2", "https://c.com/3"]);
  const a = arrange(list);
  assert.deepEqual(a.groups.map((g) => [g.domain, g.sources.length]), [["c.com", 3]]);
  assert.deepEqual(a.rest.map((s) => s.domain), ["a.com", "b.com"]);
  assert.deepEqual(arrange([]), { groups: [], rest: [] });
});
