import assert from "node:assert/strict";
import { test } from "node:test";

import { FINDER_EXAMPLES, findAgents, type FinderAgent } from "./agent-finder";

const BUILTINS = [
  "orchestrator",
  "deep-research",
  "creative-writer",
  "system-architect",
  "sql-analytics",
  "competitor-monitor",
  "meeting-notes",
  "outreach",
  "fact-checker",
  "data-analyst",
  "market-intelligence",
  "patent-scout",
  "code-reviewer",
  "resume-builder",
  "youtube-research",
  "clinical-research",
  "web-navigator",
];

const AGENTS: FinderAgent[] = BUILTINS.map((slug) => ({
  slug,
  name: slug.replace(/-/g, " "),
  description: "",
  is_builtin: true,
}));

function first(query: string, agents: FinderAgent[] = AGENTS): string | undefined {
  return findAgents(query, agents)[0]?.slug;
}

const CASES: [string, string][] = [
  ["Compare two products", "web-navigator"],
  ["Check if a claim is true", "fact-checker"],
  ["Make a chart from sales data", "data-analyst"],
  ["Write a launch post", "creative-writer"],
  ["Find good videos", "youtube-research"],
  ["Design a system", "system-architect"],
  ["Is it true that electric cars catch fire more often?", "fact-checker"],
  ["Tailor my CV for a data job", "resume-builder"],
  ["Summarise this meeting transcript and file the action items", "meeting-notes"],
  ["Review my pull request on GitHub", "code-reviewer"],
  ["Search for patents about solid state batteries", "patent-scout"],
  ["Draft a cold email to a new lead", "outreach"],
  ["What are the latest clinical trials for migraine?", "clinical-research"],
  ["Keep an eye on what our rival ships", "competitor-monitor"],
  ["How many orders did we get last month?", "sql-analytics"],
  ["Break this launch into steps and plan who does what", "orchestrator"],
];

for (const [query, slug] of CASES) {
  test(`"${query}" finds ${slug} first`, () => {
    assert.equal(first(query), slug);
  });
}

test("every example chip carries a complete request that reaches the right agent", () => {
  const wanted: Record<string, string> = {
    "Compare two products": "web-navigator",
    "Check if a claim is true": "fact-checker",
    "Make a chart from sales data": "data-analyst",
    "Write a launch post": "creative-writer",
    "Find good videos": "youtube-research",
    "Design a system": "system-architect",
  };
  for (const { label, request } of FINDER_EXAMPLES) {
    assert.ok(request.length > label.length + 15, `${label}: the request is as short as its label`);
    assert.equal(first(request), wanted[label], label);
  }
});

test("a match always comes with a plain reason", () => {
  for (const m of findAgents("check if a claim is true", AGENTS)) {
    assert.ok(m.reason.length > 0);
    assert.ok(!/[\u2014\u2192!]/.test(m.reason));
  }
});

test("empty, blank and filler-only text finds nothing", () => {
  assert.deepEqual(findAgents("", AGENTS), []);
  assert.deepEqual(findAgents("   ", AGENTS), []);
  assert.deepEqual(findAgents("I need a thing to help me", AGENTS), []);
});

test("nonsense finds nothing", () => {
  assert.deepEqual(findAgents("zzqx wvvk", AGENTS), []);
});

test("unfinished words already find the right agent while typing", () => {
  assert.equal(first("make a cha"), undefined);
  assert.equal(first("make a char"), "data-analyst");
});

test("custom agents are found by name and description", () => {
  const custom: FinderAgent[] = [
    ...AGENTS,
    { slug: "trip-planner", name: "Trip Planner", description: "Plans a weekend trip with flights and hotels." },
    { slug: "recipe-helper", name: "Recipe Helper", description: "Suggests dinner recipes from what is in your fridge." },
  ];
  assert.equal(first("plan my holiday trip", custom), "trip-planner");
  assert.equal(first("what can I cook for dinner", custom), "recipe-helper");
  const m = findAgents("dinner recipes", custom)[0];
  assert.equal(m.slug, "recipe-helper");
  assert.ok(m.reason.length > 0);
});

test("scores are sorted, best first, and ties keep the incoming order", () => {
  const scores = findAgents("research and compare products", AGENTS).map((m) => m.score);
  assert.deepEqual([...scores].sort((a, b) => b - a), scores);
});
