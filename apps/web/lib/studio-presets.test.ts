import assert from "node:assert/strict";
import test from "node:test";

import { AGENT_VISUALS } from "../components/agent-visual";
import {
  AGENT_GROUPS,
  CUSTOM_GROUP,
  FOLLOW_UP_EXTRAS,
  agentGroup,
  chatTaskCards,
  composeMarketPrompt,
  composeResearchPrompt,
  composeYoutubePrompt,
  defaultFormValues,
  followUpsFor,
  getFormSpec,
  getStudioConfig,
  hasStudioConfig,
  joinNatural,
  toolWords,
} from "./studio-presets";

const BUILTIN = Object.keys(AGENT_VISUALS);

test("default values compose a concrete prompt with no em dashes", () => {
  for (const slug of [...BUILTIN, "my-custom-agent"]) {
    const spec = getFormSpec(slug);
    const prompt = spec.compose(defaultFormValues(spec));
    assert.ok(prompt.length > 30, `${slug} prompt too short`);
    assert.ok(!prompt.includes("—"), `${slug} prompt has an em dash`);
    assert.ok(!/undefined|\[object/.test(prompt), `${slug} prompt has a gap: ${prompt}`);
  }
});

test("every field has a unique id and segmented defaults are real options", () => {
  for (const slug of [...BUILTIN, "custom"]) {
    const spec = getFormSpec(slug);
    const ids = new Set<string>();
    for (const f of spec.fields) {
      assert.ok(!ids.has(f.id), `${slug}: duplicate field ${f.id}`);
      ids.add(f.id);
      if (f.kind === "segmented") {
        assert.ok(f.options.includes(f.default), `${slug}.${f.id} default not in options`);
        assert.ok(f.options.length >= 2 && f.options.length <= 5, `${slug}.${f.id} option count`);
      }
      if (f.kind === "chips") {
        for (const d of f.default) assert.ok(f.options.includes(d), `${slug}.${f.id} default ${d}`);
      }
    }
  }
});

test("a form composer never crashes on missing or odd values", () => {
  for (const slug of [...BUILTIN, "custom"]) {
    const spec = getFormSpec(slug);
    assert.doesNotThrow(() => spec.compose({}));
    assert.doesNotThrow(() => spec.compose({ topic: 42 as unknown as string, level: ["x"] }));
  }
});

test("the youtube form keeps the old composer output", () => {
  const spec = getFormSpec("youtube-research");
  const viaForm = spec.compose({ topic: "RAG", level: "Intermediate", count: "5" });
  assert.equal(viaForm, composeYoutubePrompt("RAG", "Intermediate", 5));
  assert.equal(spec.compose(defaultFormValues(spec)), composeYoutubePrompt("", "Beginner", 3));
});

test("the market and research forms keep the old composer output", () => {
  const market = getFormSpec("market-intelligence");
  assert.equal(
    market.compose({ subject: "Batteries", region: "Europe", focus: ["Players", "Size"] }),
    composeMarketPrompt("Batteries", "Europe", ["Players", "Size"]),
  );
  const research = getFormSpec("deep-research");
  assert.equal(
    research.compose({ question: "Why?", depth: "Thorough" }),
    composeResearchPrompt("Why?", "Thorough"),
  );
});

test("a form uses the text the person typed", () => {
  const spec = getFormSpec("competitor-monitor");
  const prompt = spec.compose({ company: "Wallbox", look: ["Pricing"] });
  assert.match(prompt, /Wallbox/);
  assert.match(prompt, /pricing/);
});

test("meeting notes use a pasted transcript instead of the sample", () => {
  const spec = getFormSpec("meeting-notes");
  const own = spec.compose({ kind: "Retro", output: ["Decisions"], transcript: "Zed: we ship Friday." });
  assert.match(own, /Zed: we ship Friday\./);
  assert.ok(!own.includes("Gus:"));
  const sample = spec.compose({ kind: "Retro", output: ["Decisions"], transcript: "" });
  assert.match(sample, /Gus:/);
});

test("task cards are three one-click tasks plus one guided form", () => {
  for (const slug of [...BUILTIN, "custom"]) {
    const cards = chatTaskCards(slug);
    assert.equal(cards.length, 4);
    assert.deepEqual(
      cards.map((c) => c.kind),
      ["send", "send", "send", "form"],
    );
  }
});

test("agent groups cover every built-in agent and mark custom ones", () => {
  for (const slug of BUILTIN) {
    assert.notEqual(agentGroup(slug), CUSTOM_GROUP, slug);
    assert.ok((AGENT_GROUPS as readonly string[]).includes(agentGroup(slug)), slug);
  }
  assert.equal(agentGroup("my-own-agent"), CUSTOM_GROUP);
});

test("follow-ups include the shared extras once", () => {
  const list = followUpsFor("deep-research");
  for (const e of FOLLOW_UP_EXTRAS) assert.equal(list.filter((x) => x === e).length, 1);
  assert.ok(list.length > getStudioConfig("deep-research").followUps.length);
  // A page that offers rewrites or a table itself does not repeat them.
  assert.ok(!followUpsFor("creative-writer").includes("Make it shorter"));
  assert.ok(!followUpsFor("data-analyst").includes("Turn it into a table"));
});

test("joinNatural and toolWords read like plain English", () => {
  assert.equal(joinNatural([]), "");
  assert.equal(joinNatural(["a"]), "a");
  assert.equal(joinNatural(["a", "b"]), "a and b");
  assert.equal(joinNatural(["a", "b", "c"]), "a, b and c");
  assert.equal(toolWords("web_search"), "Searches the web");
  assert.equal(toolWords("some_new_tool"), "some new tool");
});

test("an agent address like constructor is a custom agent, not a JavaScript function", () => {
  for (const slug of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    assert.equal(hasStudioConfig(slug), false, slug);
    assert.equal(typeof getStudioConfig(slug).presets.slice, "function", slug);
    assert.equal(agentGroup(slug), CUSTOM_GROUP, slug);
    assert.equal(Array.isArray(getFormSpec(slug).fields), true, slug);
    assert.equal(toolWords(slug), slug.replace(/_/g, " "), slug);
  }
});
