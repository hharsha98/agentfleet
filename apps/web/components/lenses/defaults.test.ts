import assert from "node:assert/strict";
import test from "node:test";

import { parseFindings, codeFromRequest } from "./review/findings";
import { defaultRequestFor } from "./defaults";

test("every agent with a bench has a default request, and others have none", () => {
  for (const slug of ["system-architect", "data-analyst", "sql-analytics", "youtube-research", "fact-checker", "code-reviewer", "deep-research", "market-intelligence", "clinical-research", "patent-scout", "competitor-monitor", "web-navigator", "creative-writer", "outreach", "meeting-notes", "orchestrator"]) {
    const r = defaultRequestFor(slug);
    assert.ok(r && r.length > 40, slug);
    assert.ok(!r.includes("\u2014"), `${slug} has an em dash`);
  }
  assert.equal(defaultRequestFor("unknown"), null);
  assert.ok(codeFromRequest(defaultRequestFor("code-reviewer") ?? ""));
  assert.deepEqual(parseFindings(defaultRequestFor("code-reviewer") ?? ""), []);
});
