import assert from "node:assert/strict";
import { test } from "node:test";

import { GOAL_MAX } from "./launcher-logic";
import {
  RECIPES,
  composeRecipe,
  findRecipe,
  likelyTeam,
  recipeReady,
  teamWaves,
  templatePieces,
} from "./recipes";

test("six recipes, each blank has three suggestions", () => {
  assert.deepEqual(RECIPES.map((r) => r.label), ["Compare", "Research", "Plan", "Write", "Check facts", "Analyse data"]);
  for (const r of RECIPES) for (const b of r.blanks) assert.equal(b.suggestions.length, 3);
});

test("compare composes a plain sentence and needs both products", () => {
  const r = findRecipe("compare")!;
  assert.equal(recipeReady(r, { a: "Notion" }), false);
  assert.equal(composeRecipe(r, { a: "Notion" }), "");
  assert.equal(
    composeRecipe(r, { a: "Notion", b: "Obsidian" }),
    "Compare Notion and Obsidian for a small team. End with a table and a recommendation.",
  );
  assert.equal(
    composeRecipe(r, { a: " Notion. ", b: "Obsidian", who: "students", end: "clear winner" }),
    "Compare Notion and Obsidian for students. End with a clear winner.",
  );
});

test("every template has a blank for each placeholder", () => {
  for (const r of RECIPES) {
    const ids = [...r.template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
    assert.deepEqual(ids.sort(), r.blanks.map((b) => b.id).sort());
  }
});

test("goals never pass the API limit", () => {
  const r = findRecipe("check")!;
  assert.ok(composeRecipe(r, { claims: "x".repeat(5000) }).length <= GOAL_MAX);
});

test("the pieces of a recipe put its sentence back together", () => {
  assert.equal(templatePieces(findRecipe("write")!).filter((p) => "blank" in p).length, 3);
  for (const r of RECIPES) {
    const rebuilt = templatePieces(r).map((p) => ("text" in p ? p.text : `{${p.blank.id}}`)).join("");
    assert.equal(rebuilt, r.template);
  }
});

test("likely team", () => {
  assert.deepEqual(likelyTeam("write", ""), ["creative-writer", "fact-checker"]);
  assert.deepEqual(likelyTeam(null, ""), ["deep-research", "creative-writer"]);
  assert.ok(likelyTeam(null, "Find 3 YouTube videos about SQL").includes("youtube-research"));
  assert.ok(likelyTeam(null, "analyse our sales data and compare regions").length <= 4);
  assert.deepEqual(teamWaves(["deep-research", "web-navigator", "creative-writer"]), [["goal"], ["deep-research", "web-navigator"], ["creative-writer"]]);
});
