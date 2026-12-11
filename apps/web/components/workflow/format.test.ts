import assert from "node:assert/strict";
import { test } from "node:test";

import { agentDisplayName } from "./format";

test("agentDisplayName capitalises each word of the slug", () => {
  assert.equal(agentDisplayName("deep-research"), "Deep Research");
  assert.equal(agentDisplayName("web-navigator"), "Web Navigator");
});

test("agentDisplayName spells brand names and acronyms correctly", () => {
  assert.equal(agentDisplayName("youtube-research"), "YouTube Research");
  assert.equal(agentDisplayName("seo-auditor"), "SEO Auditor");
  assert.equal(agentDisplayName("sql-explainer"), "SQL Explainer");
});
