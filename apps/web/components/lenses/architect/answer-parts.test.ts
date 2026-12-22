import assert from "node:assert/strict";
import test from "node:test";

import { listsInCards, parseArchitectAnswer, splitLead } from "./answer-parts";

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
  assert.deepEqual(parseArchitectAnswer("Just a paragraph.\n- not under a heading"), { risks: [], buildFirst: [], complete: [] });
  assert.deepEqual(parseArchitectAnswer(""), { risks: [], buildFirst: [], complete: [] });
});

test("list items inside code fences are ignored", () => {
  const p = parseArchitectAnswer("## Risks\n```\n- fake\n```\n- real");
  assert.deepEqual(p.risks, [{ lead: undefined, text: "real" }]);
});

test("splitLead", () => {
  assert.deepEqual(splitLead("**Speed** - fast"), { lead: "Speed", text: "fast" });
  assert.deepEqual(splitLead("plain"), { text: "plain" });
});

// Word for word what a free model answered to "An online shop for handmade furniture".
const REAL = `\`\`\`mermaid
flowchart TD
    Web_app --> Login
\`\`\`

Each part is included to ensure a smooth user experience: the Web app and Phone app provide interfaces for users.

The three main risks are: 
1. Data loss or corruption due to inadequate backup and recovery mechanisms, 
2. Security breaches through the API gateway or Payments service, 
3. Scalability issues if the system is not designed to handle the expected 50,000 users.

To build first:
1. Database and File storage to establish a foundation for data management
2. Backend and API gateway to handle requests and business logic 
(Note: Building the Cache can be done in parallel)`;

test("a plain line that ends in a colon opens the lists too", () => {
  const p = parseArchitectAnswer(REAL);
  assert.deepEqual(p.risks.map((r) => r.text), [
    "Data loss or corruption due to inadequate backup and recovery mechanisms",
    "Security breaches through the API gateway or Payments service",
    "Scalability issues if the system is not designed to handle the expected 50,000 users.",
  ]);
  assert.deepEqual(p.buildFirst.map((r) => r.text), [
    "Database and File storage to establish a foundation for data management",
    "Backend and API gateway to handle requests and business logic (Note: Building the Cache can be done in parallel)",
  ]);
});

test("a list opened by a plain line ends with the list", () => {
  const p = parseArchitectAnswer("The main risks are:\n- One\n- Two\n\nWhy each part is there:\n- Login keeps people apart");
  assert.deepEqual(p.risks.map((r) => r.text), ["One", "Two"]);
  assert.deepEqual(parseArchitectAnswer("Let us start with the main parts:\n- Backend\n- Database"), { risks: [], buildFirst: [], complete: [] });
});

test("numbered answers: the third and fourth point hold the lists", () => {
  const p = parseArchitectAnswer(
    "2. Why each part is there: speed.\n3. The three main risks:\n   - Data loss\n   - Slow search\n4. What to build first:\n   1. Login\n   2. Backend\n5. Something else\n   - not a step",
  );
  assert.deepEqual(p.risks.map((r) => r.text), ["Data loss", "Slow search"]);
  assert.deepEqual(p.buildFirst.map((r) => r.text), ["Login", "Backend"]);
});

test("a bold name on its own line keeps the sentence under it", () => {
  const p = parseArchitectAnswer("## Main risks\n1. **Cost spike:**\n   the bill grows with **every** chat\n\n2. **Data loss**\n\n   Make a copy every night.");
  assert.deepEqual(p.risks, [
    { lead: "Cost spike", text: "the bill grows with every chat" },
    { lead: "Data loss", text: "Make a copy every night." },
  ]);
});

test("only a list that is complete in a card is left out of the text", () => {
  assert.deepEqual([...listsInCards(REAL)], [
    [8, ""], // "The three main risks are:" goes with its list
    [9, "The main risks are"],
    [13, ""],
    [14, "What to build first is"],
  ]);
  // A heading stays, so the page keeps its outline.
  const headed = REAL.replace("The three main risks are: ", "## Main risks").replace("To build first:", "## Build first");
  assert.deepEqual([...listsInCards(headed).keys()], [9, 14]);
  // Without a drawing there are no cards, so nothing may go missing.
  assert.equal(listsInCards(REAL.replace("mermaid", "text")).size, 0);
  // Too long for a card, or more points than it holds: the text keeps the list.
  const long = `${"word ".repeat(120)}end`;
  const cut = parseArchitectAnswer(`## Risks\n- ${long}\n- short`);
  assert.deepEqual(cut.complete, []);
  assert.match(cut.risks[0].text, /word …$/);
  assert.deepEqual(parseArchitectAnswer(`## Risks\n${Array.from({ length: 9 }, (_, i) => `- risk ${i}`).join("\n")}`).complete, []);
  assert.deepEqual(parseArchitectAnswer("## Risks\n- one\n  ```\n  code\n  ```\n- two").complete, []);
  // One of two lists fits: only that one is left out, and the line that opened the other stays.
  const half = `The main risks are:\n- ${long}\n\nTo build first:\n1. Login`;
  assert.deepEqual(parseArchitectAnswer(half).complete, [{ line: 5, card: "buildFirst", openedBy: 4 }]);
});
