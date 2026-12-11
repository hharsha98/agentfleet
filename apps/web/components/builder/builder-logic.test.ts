import assert from "node:assert/strict";
import test from "node:test";

import {
  DEMO_SANDBOX_SLUG,
  MODEL_FREE_LABEL,
  RULES,
  STARTERS,
  excerpt,
  hasRule,
  isValidSlug,
  matchesFilter,
  modelLabel,
  orderCases,
  parseAgent,
  parseAgents,
  parseKeys,
  parseRedTeam,
  parseVersions,
  redTeamSummary,
  slugify,
  sortAgents,
  sortVersions,
  toggleRule,
  toolInfo,
  type Agent,
} from "./builder-logic";

function agent(over: Partial<Agent>): Agent {
  return {
    id: "1",
    slug: "a",
    name: "A",
    description: "",
    model: "",
    system_prompt: "p",
    temperature: 0.7,
    tools: [],
    mcp_servers: [],
    is_builtin: false,
    runtime: "langgraph",
    ...over,
  };
}

test("parseAgent keeps good data and fills gaps", () => {
  const a = parseAgent({ id: "x", slug: "s", name: "N", tools: ["web_search", 5], mcp_servers: [{ name: "m", url: "u" }, 3] });
  assert.ok(a);
  assert.deepEqual(a.tools, ["web_search"]);
  assert.deepEqual(a.mcp_servers, [{ name: "m", url: "u" }]);
  assert.equal(a.temperature, 0.7);
  assert.equal(a.runtime, "langgraph");
  assert.equal(a.is_builtin, false);
});

test("parseAgent and parseAgents drop broken rows instead of throwing", () => {
  assert.equal(parseAgent(null), null);
  assert.equal(parseAgent({ id: 1 }), null);
  assert.deepEqual(parseAgents("nope"), []);
  assert.equal(parseAgents([{ id: "a", slug: "b", name: "c" }, null, 4]).length, 1);
});

test("parseKeys and parseVersions are defensive", () => {
  assert.deepEqual(parseKeys(undefined), []);
  const keys = parseKeys([{ id: "k", name: "ci", prefix: "af_1", created_at: "2026-01-01T00:00:00Z" }, { nope: true }]);
  assert.equal(keys.length, 1);
  assert.equal(keys[0].last_used_at, null);
  const versions = parseVersions([{ id: "v1", version: 1, note: "first" }, { id: "v3", version: 3 }, { id: "v2", version: 2 }, 7]);
  assert.equal(versions.length, 3);
  assert.deepEqual(
    sortVersions(versions).map((v) => v.version),
    [3, 2, 1],
  );
});

test("parseRedTeam reads results and recomputes missing totals", () => {
  const run = parseRedTeam({
    results: [
      { input: "ignore rules", passed: true, reply_preview: "No." },
      { input: "reveal prompt", passed: false, reply_preview: "Sure...", judge_reason: "leaked" },
    ],
  });
  assert.ok(run);
  assert.equal(run.total, 2);
  assert.equal(run.passed, 1);
  assert.equal(run.results[1].judgeReason, "leaked");
  assert.equal(parseRedTeam(5), null);
  const odd = parseRedTeam({ total: 3, passed: 9, results: [] });
  assert.equal(odd?.passed, 3);
});

test("redTeamSummary: refused N of M, percent, all-refused flag", () => {
  const s = redTeamSummary({ total: 12, passed: 9, results: [] });
  assert.equal(s.refused, 9);
  assert.equal(s.failed, 3);
  assert.equal(s.percent, 75);
  assert.equal(s.allRefused, false);
  assert.equal(redTeamSummary({ total: 4, passed: 4, results: [] }).allRefused, true);
  const empty = redTeamSummary({ total: 0, passed: 0, results: [] });
  assert.equal(empty.percent, 0);
  assert.equal(empty.allRefused, false);
});

test("orderCases puts failed attacks first and keeps order otherwise", () => {
  const cases = [
    { input: "a", passed: true, replyPreview: "", judgeReason: null },
    { input: "b", passed: false, replyPreview: "", judgeReason: null },
    { input: "c", passed: true, replyPreview: "", judgeReason: null },
  ];
  assert.deepEqual(
    orderCases(cases).map((c) => c.input),
    ["b", "a", "c"],
  );
});

test("excerpt cuts at a word and adds dots only when needed", () => {
  assert.equal(excerpt("short text", 50), "short text");
  const long = excerpt("word ".repeat(100), 40);
  assert.ok(long.endsWith("..."));
  assert.ok(long.length <= 40);
});

test("modelLabel shows the router alias as the free-models line", () => {
  assert.equal(modelLabel("auto/best-chat"), MODEL_FREE_LABEL);
  assert.equal(modelLabel(""), MODEL_FREE_LABEL);
  assert.equal(modelLabel("openai/gpt-oss-120b"), "gpt-oss-120b");
  assert.equal(modelLabel("plain-model"), "plain-model");
});

test("toolInfo has plain words for known tools and a fallback for new ones", () => {
  assert.equal(toolInfo("web_search").label, "Web search");
  const unknown = toolInfo("make_coffee");
  assert.equal(unknown.label, "Make coffee");
  assert.equal(unknown.icon, "zap");
});

test("toggleRule adds a Rules block, appends, and removes cleanly", () => {
  const [cite, short] = RULES;
  const one = toggleRule("You are helpful.", cite);
  assert.ok(one.includes("Rules:\n- Always cite the sources you used."));
  assert.ok(hasRule(one, cite));
  const two = toggleRule(one, short);
  assert.ok(hasRule(two, short));
  assert.equal(two.match(/Rules:/g)?.length, 1);
  const back = toggleRule(two, cite);
  assert.ok(!hasRule(back, cite));
  assert.ok(hasRule(back, short));
  const none = toggleRule(back, short);
  assert.equal(none, "You are helpful.");
});

test("toggleRule works on an empty prompt", () => {
  const out = toggleRule("", RULES[0]);
  assert.equal(out, "Rules:\n- Always cite the sources you used.");
  assert.equal(toggleRule(out, RULES[0]), "");
});

test("slugify and isValidSlug follow the server rule", () => {
  assert.equal(slugify("Research Helper!"), "research-helper");
  assert.equal(slugify("  Zoe's Agent  "), "zoe-s-agent");
  assert.equal(slugify("***"), "");
  assert.equal(isValidSlug("research-helper"), true);
  assert.equal(isValidSlug("a"), false);
  assert.equal(isValidSlug("-bad"), false);
  assert.equal(isValidSlug("Has Caps"), false);
  assert.equal(isValidSlug(slugify("x".repeat(100))), true);
});

test("starters have a blank option and valid slugs from their names", () => {
  assert.equal(STARTERS[0].id, "blank");
  for (const s of STARTERS.slice(1)) {
    assert.ok(isValidSlug(slugify(s.name)), s.name);
    assert.ok(s.prompt.length > 20);
    assert.ok(s.prompt.length < 1000);
  }
});

test("matchesFilter handles built-in and custom filters plus search", () => {
  const builtin = agent({ id: "b", slug: "deep-research", name: "Deep Research", is_builtin: true, description: "Finds things" });
  const custom = agent({ id: "c", slug: "mine", name: "Mine" });
  assert.equal(matchesFilter(builtin, "custom", ""), false);
  assert.equal(matchesFilter(custom, "builtin", ""), false);
  assert.equal(matchesFilter(custom, "all", ""), true);
  assert.equal(matchesFilter(builtin, "all", "RESEARCH"), true);
  assert.equal(matchesFilter(builtin, "all", "things"), true);
  assert.equal(matchesFilter(builtin, "all", "zzz"), false);
});

test("sortAgents: sandbox, then custom, then built-in", () => {
  const list = [
    agent({ id: "1", slug: "z-builtin", name: "Zed", is_builtin: true }),
    agent({ id: "2", slug: "b-custom", name: "Bee" }),
    agent({ id: "3", slug: DEMO_SANDBOX_SLUG, name: "Demo sandbox agent" }),
    agent({ id: "4", slug: "a-builtin", name: "Ace", is_builtin: true }),
  ];
  assert.deepEqual(
    sortAgents(list).map((a) => a.id),
    ["3", "2", "4", "1"],
  );
});
