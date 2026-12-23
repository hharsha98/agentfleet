import assert from "node:assert/strict";
import { test } from "node:test";

import { shortPromise } from "@/lib/short-text";

import { promiseFor, shortTitle, toolWordsFor, wordsFor } from "./agent-copy";

const BUILTINS = [
  "orchestrator", "deep-research", "creative-writer", "system-architect", "sql-analytics", "competitor-monitor",
  "meeting-notes", "outreach", "fact-checker", "data-analyst", "market-intelligence", "patent-scout",
  "code-reviewer", "resume-builder", "youtube-research", "clinical-research", "web-navigator",
];

const agent = (slug: string, description = "", is_builtin = true) => ({ slug, name: slug, description, is_builtin });

test("every built-in has a promise of six words or fewer", () => {
  for (const slug of BUILTINS) {
    const p = promiseFor(agent(slug));
    assert.ok(p.split(" ").length <= 6, `${slug}: ${p}`);
  }
});

test("copy uses no dashes, arrows or exclamation marks", () => {
  for (const slug of BUILTINS) {
    const w = wordsFor(agent(slug));
    const all = [w.promise, w.about, ...w.goodAt].join(" ");
    assert.ok(!/[\u2014\u2192!\u00b7]/.test(all), slug);
  }
});

test("a custom agent promises with the start of its description", () => {
  const a = agent("trip-planner", "Plans a weekend trip with flights and hotels. Keeps it cheap.", false);
  assert.equal(promiseFor(a), "Plans a weekend trip with flights and hotels");
  assert.equal(wordsFor(a).goodAt.length, 3);
});

test("a custom agent without a description still has a promise", () => {
  assert.equal(promiseFor(agent("x1", "", false)), "Made in the workshop");
});

test("shortTitle cuts at a word boundary within 60 characters", () => {
  const long = "Compare the most used AI agent frameworks in 2026 (for example LangGraph, CrewAI, AutoGen).";
  const t = shortTitle(long);
  assert.ok(t.length <= 60);
  assert.ok(long.startsWith(t));
  assert.ok(!t.endsWith(" "));
  assert.equal(shortTitle("Short one"), "Short one");
});

test("shortTitle never leaves a bracket open", () => {
  const long = "Compare the most used AI agent frameworks in 2026 (for example LangGraph, CrewAI, AutoGen).";
  assert.equal(shortTitle(long, 80), "Compare the most used AI agent frameworks in 2026");
});

test("a long description is cut with dots and never on a loose word", () => {
  assert.equal(shortPromise("Builds a quick competitive snapshot of a company and its rivals."), "Builds a quick competitive snapshot of a company…");
  assert.equal(shortPromise("Crawls a page's public signals and suggests improvements for search engines"), "Crawls a page's public signals and suggests improvements…");
  assert.equal(shortPromise("Turns raw notes from a call into the next steps", 5), "Turns raw notes…");
  assert.equal(shortPromise("Explains code."), "Explains code");
  assert.equal(shortPromise("Sorts bug reports: how bad it is, where it is, and what to do next."), "Sorts bug reports");
  assert.equal(shortPromise(""), "");
});

test("tool words have a label and a promise, and say what needs setup", () => {
  assert.equal(toolWordsFor("web_search").label, "Search the web");
  assert.ok(toolWordsFor("send_slack").setup);
  assert.ok(toolWordsFor("some_new_tool").label.length > 0);
});
