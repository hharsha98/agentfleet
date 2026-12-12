import assert from "node:assert/strict";
import { test } from "node:test";

import {
  GOAL_MAX,
  MISSION_KINDS,
  clampGoal,
  composeGoal,
  defaultAnswers,
  findKind,
  launcherStep,
  numberWord,
} from "./launcher-logic";

function kind(id: string) {
  const k = findKind(id);
  assert.ok(k, `kind ${id} exists`);
  return k;
}

test("there are six mission types with agents, a topic and a length control", () => {
  assert.equal(MISSION_KINDS.length, 6);
  for (const k of MISSION_KINDS) {
    assert.ok(k.agents.length >= 2, k.id);
    assert.ok(k.topic.suggestions.length >= 3, k.id);
    assert.ok(k.length.options.some((o) => o.value === k.length.default), k.id);
  }
});

test("no topic means no goal, so Launch stays off", () => {
  for (const k of MISSION_KINDS) {
    assert.equal(composeGoal(k, defaultAnswers(k)), "");
    assert.equal(composeGoal(k, { ...defaultAnswers(k), topic: "   " }), "");
  }
});

test("research goal names topic, length and audience", () => {
  const k = kind("research");
  const goal = composeGoal(k, {
    ...defaultAnswers(k),
    topic: "open-source vector databases",
    audience: ["A small team"],
  });
  assert.match(goal, /^Research open-source vector databases/);
  assert.match(goal, /one-page write-up/);
  assert.match(goal, /for a small team$/);
});

test("compare spells the count out and follows the length", () => {
  const k = kind("compare");
  const goal = composeGoal(k, {
    topic: "vector databases",
    audience: [],
    count: 4,
    length: "detailed",
  });
  assert.equal(
    goal,
    "Compare the four most popular vector databases and write a detailed report recommendation",
  );
  assert.equal(numberWord(3), "three");
  assert.equal(numberWord(9), "9");
});

test("learning plan length changes the plan, not a word count", () => {
  const k = kind("learning");
  const week = composeGoal(k, { ...defaultAnswers(k), topic: "LangGraph" });
  assert.equal(
    week,
    "Find 3 good YouTube videos to learn LangGraph and turn them into a one-week study plan",
  );
  const day = composeGoal(k, {
    ...defaultAnswers(k),
    topic: "LangGraph",
    length: "short",
    audience: ["Complete beginner"],
  });
  assert.match(day, /one-day study plan for a complete beginner learner$/);
});

test("market map uses region and count", () => {
  const k = kind("market");
  const goal = composeGoal(k, {
    topic: "EV-charging networks",
    audience: ["Germany"],
    count: 5,
    length: "page",
  });
  assert.equal(
    goal,
    "Map the top 5 EV-charging networks in Germany and summarise how they differ in a one-page summary",
  );
});

test("design joins several must-haves", () => {
  const k = kind("design");
  const goal = composeGoal(k, {
    ...defaultAnswers(k),
    topic: "a customer-support AI assistant",
    audience: ["a human approval step", "audit logging", "low running cost"],
  });
  assert.match(
    goal,
    /^Design the architecture for a customer-support AI assistant, including a human approval step, audit logging and low running cost\./,
  );
});

test("write asks for fact-checking", () => {
  const k = kind("write");
  const goal = composeGoal(k, { ...defaultAnswers(k), topic: "what an agent is", audience: ["Managers"] });
  assert.equal(
    goal,
    "Write a one-page write-up about what an agent is for managers, and fact-check the main claims",
  );
});

test("whitespace and trailing full stops in the topic are tidied", () => {
  const k = kind("research");
  const goal = composeGoal(k, { ...defaultAnswers(k), topic: "  cloud   costs. " });
  assert.match(goal, /^Research cloud costs and write/);
});

test("goals never pass the API limit", () => {
  const k = kind("research");
  const goal = composeGoal(k, { ...defaultAnswers(k), topic: "x".repeat(5000) });
  assert.equal(goal.length, GOAL_MAX);
  assert.equal(clampGoal("  short  "), "short");
});

test("launcher step follows the choices", () => {
  const k = kind("write");
  assert.equal(launcherStep(null, ""), 0);
  assert.equal(launcherStep(k, ""), 1);
  assert.equal(launcherStep(k, "Write something"), 2);
});

test("findKind is forgiving", () => {
  assert.equal(findKind(null), null);
  assert.equal(findKind("nope"), null);
});
