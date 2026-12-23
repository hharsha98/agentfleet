import assert from "node:assert/strict";
import test from "node:test";

import { AGENT_VISUALS } from "../components/agent-visual";
import {
  getsFor,
  ownStartsFor,
  presetIcon,
  presetLine,
  skillsFor,
  softLineFor,
  timeHint,
} from "./studio-copy";
import { getStudioConfig } from "./studio-presets";

const BUILTIN = Object.keys(AGENT_VISUALS);
const BAD = /—|–|·|->|→|!|snake_case/;

test("every built-in agent has a short, plain second line", () => {
  for (const slug of BUILTIN) {
    const line = softLineFor(slug);
    assert.ok(line.split(" ").length <= 8, `${slug}: too long: ${line}`);
    assert.ok(!BAD.test(line), `${slug}: bad character in ${line}`);
  }
  assert.equal(softLineFor("system-architect"), "Draws the blueprint for your idea");
});

test("a custom agent gets a line from its description, or a friendly default", () => {
  assert.equal(
    softLineFor("my-bot", "Answers questions about our returns policy. It reads the policy file."),
    "Answers questions about our returns policy",
  );
  assert.equal(softLineFor("my-bot", ""), "Your own agent, ready for a job");
  assert.equal(softLineFor("my-bot", "Helps."), "Your own agent, ready for a job");
});

test("three skills and three results for every agent, custom ones included", () => {
  for (const slug of [...BUILTIN, "custom-one"]) {
    assert.equal(skillsFor(slug).length, 3, slug);
    assert.equal(getsFor(slug).length, 3, slug);
    for (const text of [...getsFor(slug), ...skillsFor(slug).map((s) => `${s.label} ${s.caption}`)]) {
      assert.ok(!BAD.test(text), `${slug}: bad character in ${text}`);
    }
  }
});

test("every starter has a short line that is not its prompt", () => {
  for (const slug of BUILTIN) {
    for (const p of getStudioConfig(slug).presets) {
      const line = presetLine(slug, p.title);
      assert.ok(line.length > 8 && line.length < 70, `${slug}/${p.title}: ${line}`);
      assert.notEqual(line, p.prompt);
      assert.ok(!BAD.test(line), line);
    }
  }
});

test("starter icons follow the topic", () => {
  assert.equal(presetIcon("Revenue by region (chart)", "zap"), "chart-column");
  assert.equal(presetIcon("Learn LangGraph in 2026", "zap"), "play");
  assert.equal(presetIcon("A warm cold email", "zap"), "mail");
  assert.equal(presetIcon("Something else", "bot"), "bot");
});

test("time hints are honest ranges", () => {
  assert.equal(timeHint([]), "about 15 seconds");
  assert.equal(timeHint(["sql_query"]), "about 10 seconds");
  assert.equal(timeHint(["web_search", "fetch_url"]), "about 20 seconds");
});

test("each agent offers three ways to start writing", () => {
  assert.equal(ownStartsFor("data-analyst").length, 3);
  assert.equal(ownStartsFor("anything").length, 3);
});

test("the four starters of every built-in agent each promise something of their own", () => {
  for (const slug of BUILTIN) {
    const presets = getStudioConfig(slug).presets;
    const lines = presets.map((p) => presetLine(slug, p.title));
    assert.equal(new Set(lines).size, lines.length, `${slug}: two starters say the same: ${lines.join(" | ")}`);
    for (const line of lines) assert.ok(!BAD.test(line), `${slug}: bad character in ${line}`);
  }
});
