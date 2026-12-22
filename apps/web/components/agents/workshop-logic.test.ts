import assert from "node:assert/strict";
import { test } from "node:test";

import { PROMPT_MAX, slugify, type Agent } from "@/components/builder/builder-logic";

import {
  DEFAULT_PERSONALITY,
  IDEAS,
  composeInstructions,
  draftErrors,
  draftFromAgent,
  draftFromIdea,
  emptyDraft,
  isDirty,
  parseDraft,
  readiness,
  serializeDraft,
  suggestName,
  withInstructions,
} from "./workshop-logic";

const OFFERED = ["web_search", "fetch_url", "search_documents"];

test("there are eight starting ideas, one of them blank", () => {
  assert.equal(IDEAS.length, 8);
  assert.ok(IDEAS.some((i) => i.id === "blank"));
});

test("every idea writes valid instructions and a valid name", () => {
  for (const idea of IDEAS.filter((i) => i.id !== "blank")) {
    const d = draftFromIdea(idea, OFFERED, []);
    const e = draftErrors(d, []);
    assert.equal(e.name, null, idea.id);
    assert.equal(e.prompt, null, idea.id);
    assert.ok(d.prompt.includes(idea.job.replace(/\.$/, "")), idea.id);
    assert.ok(d.prompt.length < PROMPT_MAX);
  }
});

test("ideas only switch on tools the server offers", () => {
  const trip = IDEAS.find((i) => i.id === "trip")!;
  assert.deepEqual(draftFromIdea(trip, ["web_search"], []).tools, ["web_search"]);
  assert.deepEqual(draftFromIdea(trip, [], []).tools, []);
});

test("choices are written into the instructions", () => {
  const text = composeInstructions("Trip Pilot", "Plan trips", {
    ...DEFAULT_PERSONALITY,
    tone: "direct",
    length: "short",
    language: "German",
    unknown: "ask",
    never: ["Give legal advice"],
  });
  assert.ok(text.startsWith("You are Trip Pilot."));
  assert.ok(text.includes("direct and to the point"));
  assert.ok(text.includes("three sentences or fewer"));
  assert.ok(text.includes("Always reply in German."));
  assert.ok(text.includes("ask one short question"));
  assert.ok(text.includes("- give legal advice"));
});

test("changing a choice rewrites the instructions until they are edited by hand", () => {
  const d = draftFromIdea(IDEAS[0], OFFERED, []);
  const changed = withInstructions({ ...d, personality: { ...d.personality, tone: "playful" } });
  assert.ok(changed.prompt.includes("playful"));
  const hand = { ...changed, prompt: "My own words.", promptEdited: true };
  assert.equal(withInstructions({ ...hand, personality: { ...hand.personality, tone: "direct" } }).prompt, "My own words.");
});

test("an empty draft has empty instructions and is not dirty", () => {
  const d = withInstructions(emptyDraft());
  assert.equal(d.prompt, "");
  assert.equal(isDirty(d), false);
  assert.equal(isDirty({ ...d, name: "x" }), true);
});

test("suggested names are friendly, valid and different for each press", () => {
  const job = "Plan trips: suggest places to see and food to try";
  const names = [0, 1, 2, 3].map((s) => suggestName(job, s));
  assert.equal(new Set(names).size, 4);
  for (const n of names) assert.ok(slugify(n).length >= 2, n);
  assert.equal(suggestName(job, 1), suggestName(job, 1));
});

test("suggested names avoid names that are taken", () => {
  const first = suggestName("recipes for dinner", 0);
  assert.notEqual(suggestName("recipes for dinner", 0, [first]), first);
});

test("a taken name is reported in plain words and blocks saving", () => {
  const d = draftFromIdea(IDEAS[0], OFFERED, []);
  const e = draftErrors(d, ["trip-planner"]);
  assert.match(e.name ?? "", /already used/);
  assert.equal(readiness(d, ["trip-planner"], false).canSave, false);
});

test("readiness counts steps and says when saving is possible", () => {
  let d = draftFromIdea(IDEAS[0], OFFERED, []);
  assert.equal(readiness(d, [], false).line, "1 of 4 done, you can already save it");
  d = { ...d, visited: ["job", "personality", "tools"] };
  assert.equal(readiness(d, [], false).line, "3 of 4 done, you can already save it");
  assert.equal(readiness(d, [], true).line, "All 4 done. Save it to keep it.");
  assert.equal(readiness(d, [], true, true).line, "All 4 done. Your agent is ready.");
  assert.match(readiness(emptyDraft(), [], false).line, /Add a name and a job/);
});

test("a copy is filled in from the agent and starts with Copy of", () => {
  const agent: Agent = {
    id: "1", slug: "deep-research", name: "Deep Research", description: "Searches the web.", model: "auto/best-chat",
    system_prompt: "You are a researcher.", temperature: 0.3, tools: ["web_search"], mcp_servers: [], is_builtin: true, runtime: "langgraph",
  };
  const d = draftFromAgent(agent, []);
  assert.equal(d.name, "Copy of Deep Research");
  assert.equal(d.prompt, "You are a researcher.");
  assert.equal(d.promptEdited, true);
  assert.deepEqual(d.tools, ["web_search"]);
  assert.equal(d.model, "");
  assert.equal(draftErrors(d, []).name, null);
  assert.equal(draftFromAgent(agent, ["Copy of Deep Research"]).name, "Copy of Deep Research 2");
});

test("a saved draft survives a round trip and bad data gives null", () => {
  const d = draftFromIdea(IDEAS[1], OFFERED, []);
  assert.deepEqual(parseDraft(serializeDraft(d)), d);
  assert.equal(parseDraft("not json"), null);
  assert.equal(parseDraft(null), null);
  assert.equal(parseDraft(JSON.stringify({ name: 3 })), null);
  const odd = parseDraft(JSON.stringify({ name: "x", job: "y", personality: { tone: "weird" }, temperature: 9 }));
  assert.equal(odd?.personality.tone, "friendly");
  assert.equal(odd?.temperature, 0.7);
});
