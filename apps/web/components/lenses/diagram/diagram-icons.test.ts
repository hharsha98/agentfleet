import assert from "node:assert/strict";
import test from "node:test";

import { lookFor } from "./diagram-icons";

test("words in the label choose the icon", () => {
  const cases: [string, string][] = [
    ["Postgres database", "database"],
    ["Message queue", "inbox"],
    ["Redis cache", "zap"],
    ["LLM provider", "bot"],
    ["AI assistant", "bot"],
    ["API gateway", "network"],
    ["Login (OAuth)", "key"],
    ["Driver", "user"],
    ["Mobile app", "smartphone"],
    ["Web app", "globe"],
    ["Search index", "search"],
    ["Payments", "credit-card"],
    ["Background jobs", "clock"],
    ["Notifications", "bell"],
    ["File storage", "folder"],
    ["Backend", "server"],
  ];
  for (const [label, icon] of cases) assert.equal(lookFor(label).icon, icon, label);
});

test("the shape decides when the words say nothing", () => {
  assert.equal(lookFor("Thing", "cylinder").icon, "database");
  assert.equal(lookFor("Thing", "diamond").icon, "scale");
  assert.equal(lookFor("Thing").icon, "blocks");
});

test("the word suggested does not change the icon", () => {
  assert.equal(lookFor("Cache (suggested)").icon, "zap");
});

test("short words do not match inside other words", () => {
  assert.notEqual(lookFor("Maintain").icon, "bot");
  assert.notEqual(lookFor("Said").icon, "bot");
});

test("kinds get their colour, risks and outsiders are grey", () => {
  assert.equal(lookFor("Web app").tone, "green");
  assert.equal(lookFor("API gateway").tone, "blue");
  assert.equal(lookFor("Backend").tone, "violet");
  assert.equal(lookFor("Database").tone, "cyan");
  assert.equal(lookFor("Redis cache").tone, "amber");
  assert.equal(lookFor("External payment vendor").tone, "grey");
  assert.equal(lookFor("Risk: outage").tone, "grey");
});
