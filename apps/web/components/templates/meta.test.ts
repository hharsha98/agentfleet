import assert from "node:assert/strict";
import { test } from "node:test";

import { categoryLabel, cleanTemplates, examplesFor, lookFor, needsSetup, parseInstall, sampleFor } from "./meta";

test("cleanTemplates drops junk and fills gaps", () => {
  const list = cleanTemplates([{ slug: "a", name: "A", tools: ["web_search", 4] }, null, { name: "no slug" }]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].tools, ["web_search"]);
  assert.equal(list[0].category, "other");
  assert.deepEqual(cleanTemplates("nope"), []);
});

test("lookFor and examplesFor fall back sensibly", () => {
  assert.equal(lookFor({ slug: "seo-auditor", category: "research" }).icon, "search");
  assert.equal(lookFor({ slug: "new", category: "writing" }).hue, "violet");
  assert.equal(lookFor({ slug: "new", category: "zzz" }).icon, "bot");
  assert.equal(examplesFor({ slug: "bug-triager", name: "Bug Triager" }).length, 2);
  assert.equal(examplesFor({ slug: "new", name: "New" }).length, 2);
  assert.equal(categoryLabel("ops"), "Everyday work");
});

test("parseInstall: success", () => {
  assert.deepEqual(parseInstall(201, { slug: "seo-auditor" }, "seo-auditor"), { kind: "ok", agentSlug: "seo-auditor" });
});

test("parseInstall: 409 object and old string detail both mean already installed", () => {
  const obj = parseInstall(409, { detail: { code: "already_installed", message: "x", slug: "bug-triager" } }, "bug-triager");
  assert.equal(obj.kind, "exists");
  const old = parseInstall(409, { detail: "Agent name already exists" }, "bug-triager");
  assert.equal(old.kind, "exists");
});

test("parseInstall: 429 and other errors", () => {
  const busy = parseInstall(429, {}, "x");
  assert.equal(busy.kind, "error");
  assert.match((busy as { message: string }).message, /busy/);
  const err = parseInstall(404, { detail: "Unknown template" }, "x");
  assert.equal((err as { message: string }).message, "Unknown template");
});

test("sample answers and setup flags", () => {
  assert.ok(sampleFor({ slug: "sql-explainer", name: "SQL" }).answer.includes("region"));
  assert.ok(sampleFor({ slug: "new", name: "New" }).answer.length > 10);
  assert.equal(needsSetup("slack_post"), true);
  assert.equal(needsSetup("web_search"), false);
});
