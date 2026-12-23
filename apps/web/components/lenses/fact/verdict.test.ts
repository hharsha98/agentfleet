import assert from "node:assert/strict";
import test from "node:test";

import { EXAMPLE_CLAIMS, composeClaimRequest, parseEvidence, parseVerdict } from "./verdict";

test("reads the verdict line in its usual spellings", () => {
  assert.deepEqual(parseVerdict("Verdict: Mostly true\nBecause..."), { verdict: "Mostly true", index: 3 });
  assert.equal(parseVerdict("**Verdict:** False\nx")?.verdict, "False");
  assert.equal(parseVerdict("## Verdict: Not proven")?.verdict, "Not proven");
  assert.equal(parseVerdict("verdict: MISLEADING.")?.index, 1);
  assert.equal(parseVerdict("Verdict: True")?.index, 4);
});

test("no line, no verdict, and unknown words are ignored", () => {
  assert.equal(parseVerdict("It is probably true."), null);
  assert.equal(parseVerdict("Verdict: Maybe"), null);
  assert.equal(parseVerdict(""), null);
  const late = Array(20).fill("text").join("\n") + "\nVerdict: True";
  assert.equal(parseVerdict(late), null);
});

test("evidence lists come from their headings", () => {
  const md = `Verdict: Misleading

## What speaks for it
- **Looks long:** the wall is thousands of kilometres.
- Astronauts have photographed parts of it.

## What speaks against it
1. It is very narrow.
2. Most astronauts say they cannot see it.

## Sources
- https://example.com`;
  const e = parseEvidence(md);
  assert.equal(e.forIt.length, 2);
  assert.deepEqual(e.forIt[0], { lead: "Looks long", text: "the wall is thousands of kilometres." });
  assert.equal(e.against.length, 2);
});

test("no sections, no lists", () => {
  assert.deepEqual(parseEvidence("Verdict: True\nJust text."), { forIt: [], against: [], found: [] });
});

test("the request asks for the verdict line", () => {
  const text = composeClaimRequest("Cats land on their feet");
  assert.match(text, /Cats land on their feet/);
  assert.match(text, /Verdict: True, Mostly true, Misleading, False or Not proven/);
  assert.match(text, /What speaks for it/);
  assert.equal(EXAMPLE_CLAIMS.length, 6);
  assert.match(composeClaimRequest(" "), /Great Wall/);
});

// The shape the fact checker's own instructions produce: TRUE, FALSE or UNVERIFIABLE.
const STAND_IN_FALSE = `**FALSE**

The claim conflicts with what reliable sources say. The correct version is given below.

## Evidence
- The Eiffel Tower stands on the Champ de Mars in **Paris**, France, not in Berlin.
- Berlin's best-known landmark of this kind is the Fernsehturm (TV Tower).

## Sources
1. [Example](https://example.org)`;

test("the agent's own TRUE / FALSE / UNVERIFIABLE line is read", () => {
  assert.equal(parseVerdict(STAND_IN_FALSE)?.verdict, "False");
  assert.equal(parseVerdict("TRUE\n\nIndependent sources agree.")?.verdict, "True");
  assert.equal(parseVerdict("## UNVERIFIABLE\nNothing found.")?.verdict, "Not proven");
  assert.equal(parseVerdict("**UNVERIFIABLE**")?.index, 2);
  assert.equal(parseVerdict("Verdict: unverifiable")?.verdict, "Not proven");
});

test("a sentence in the first lines counts, but only when it says so plainly", () => {
  assert.equal(parseVerdict("After checking, this claim is TRUE according to NASA.")?.verdict, "True");
  assert.equal(parseVerdict("The claim is false.\nThe reason is...")?.verdict, "False");
  assert.equal(parseVerdict("The claim is not true in general."), null);
  assert.equal(parseVerdict("It might be false, it might be true."), null);
});

test("a single evidence list is kept as 'found', not split into for and against", () => {
  const e = parseEvidence(STAND_IN_FALSE);
  assert.equal(e.found.length, 2);
  assert.equal(e.forIt.length + e.against.length, 0);
  assert.match(e.found[0].text, /Champ de Mars/);
});

test("bold words and code marks never reach the page as signs", () => {
  const e = parseEvidence("TRUE\n\n## Evidence\n- The core of the claim about **large models** matches `the docs`.\n- **NASA:** says the same.");
  assert.equal(e.found.length, 2);
  for (const item of e.found) assert.doesNotMatch(`${item.lead ?? ""}${item.text}`, /[*`]/);
});
