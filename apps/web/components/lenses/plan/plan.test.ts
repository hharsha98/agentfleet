import assert from "node:assert/strict";
import test from "node:test";

import { composePlanRequest, goalFromRequest, missionLink, parsePlan } from "./plan";

const ANSWER = `Here is the plan:

1. **Research the market** (agent: market-intelligence): find three similar shops and their prices.
2. **Write the shop text** (agent: \`creative-writer\`) - turn the findings into product descriptions.
3. Check the claims: fact-checker verifies every number used.
4. A step without an agent: just do it.

Some closing words.`;

test("steps, titles and agents are read", () => {
  const p = parsePlan(ANSWER);
  assert.equal(p.length, 4);
  assert.deepEqual(p[0], { n: 1, title: "Research the market", detail: "find three similar shops and their prices.", agent: "market-intelligence", agents: ["market-intelligence"] });
  assert.equal(p[1].agent, "creative-writer");
  assert.equal(p[1].title, "Write the shop text");
  assert.equal(p[2].agent, "fact-checker");
  assert.equal(p[2].title, "Check the claims");
  assert.equal(p[3].agent, undefined);
});

test("no numbered list, no plan", () => {
  assert.deepEqual(parsePlan("I think you should start small."), []);
  assert.deepEqual(parsePlan("```\n1. code\n```"), []);
});

test("the goal travels in the request and into the link", () => {
  const r = composePlanRequest("Plan a trip & more", 5);
  assert.match(r, /exactly 5 numbered steps/);
  assert.equal(goalFromRequest(r), "Plan a trip & more");
  assert.equal(missionLink("Plan a trip & more"), "/missions?goal=Plan%20a%20trip%20%26%20more");
  assert.match(composePlanRequest(" ", 3), /handmade candles/);
});

// The orchestrator's own instructions: "explain which specialist (researcher, writer, architect) each step suits".
const STAND_IN = `Here is a plan for **a product launch**:

1. **Define the goal and the audience.** Write one sentence on what success looks like and who it is for.
2. **Gather inputs.** Researcher: collect facts and sources. Architect: sketch the structure if it needs one.
3. **Produce the first version.** Writer: draft the deliverable from the research.
4. **Review and finish.** Check facts, fix gaps, then publish or send.

**Who does what:** researcher (steps 1-2), writer (step 3), you (step 4 approval).`;

test("specialists named as roles give badges, and a step with none gets none", () => {
  const p = parsePlan(STAND_IN);
  assert.equal(p.length, 4);
  assert.equal(p[0].title, "Define the goal and the audience");
  assert.deepEqual(p[0].agents, []);
  assert.deepEqual(p[1].agents, ["deep-research", "system-architect"]);
  assert.deepEqual(p[2].agents, ["creative-writer"]);
  assert.deepEqual(p[3].agents, []);
});

test("step headings with a line below also give steps", () => {
  const p = parsePlan("## Step 1: Research the topic\nResearcher gathers three sources.\n\n## Step 2: Draft the post\n- (writer) writes it up\n\n## Notes\nNothing.");
  assert.equal(p.length, 2);
  assert.equal(p[0].title, "Research the topic");
  assert.deepEqual(p[0].agents, ["deep-research"]);
  assert.deepEqual(p[1].agents, ["creative-writer"]);
});

test("the mission link never breaks on half an emoji", () => {
  assert.doesNotThrow(() => missionLink(`${"a".repeat(299)}😀`));
});
