import assert from "node:assert/strict";
import test from "node:test";

import { parseArchitectAnswer, splitLead } from "./answer-parts";

const ANSWER = `## Overview
Some text.

\`\`\`mermaid
flowchart TD
A --> B
\`\`\`

## Main risks
1. **Cost spike:** the model bill grows with every chat.
2. Single database is a single point of failure.
- A \`cache\` can serve stale answers.

### What to build first
1. Login and the Backend
2. **Search**: so the assistant has something to read
`;

test("finds the risks and the build order", () => {
  const p = parseArchitectAnswer(ANSWER);
  assert.deepEqual(p.risks, [
    { lead: "Cost spike", text: "the model bill grows with every chat." },
    { lead: undefined, text: "Single database is a single point of failure." },
    { lead: undefined, text: "A cache can serve stale answers." },
  ]);
  assert.deepEqual(p.buildFirst, [
    { lead: undefined, text: "Login and the Backend" },
    { lead: "Search", text: "so the assistant has something to read" },
  ]);
});

test("bold-only title lines count as headings", () => {
  const p = parseArchitectAnswer("**Risks**\n- One\n- Two\n**Build first**\n- Three");
  assert.equal(p.risks.length, 2);
  assert.equal(p.buildFirst.length, 1);
});

test("no sections, no parts", () => {
  assert.deepEqual(parseArchitectAnswer("Just a paragraph.\n- not under a heading"), { risks: [], buildFirst: [] });
  assert.deepEqual(parseArchitectAnswer(""), { risks: [], buildFirst: [] });
});

test("list items inside code fences are ignored", () => {
  const p = parseArchitectAnswer("## Risks\n```\n- fake\n```\n- real");
  assert.deepEqual(p.risks, [{ lead: undefined, text: "real" }]);
});

test("splitLead", () => {
  assert.deepEqual(splitLead("**Speed** - fast"), { lead: "Speed", text: "fast" });
  assert.deepEqual(splitLead("plain"), { text: "plain" });
});
