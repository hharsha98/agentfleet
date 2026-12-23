import assert from "node:assert/strict";
import test from "node:test";

import {
  SAMPLES,
  clampLines,
  parseReview,
  codeFromRequest,
  composeReviewRequest,
  countsText,
  numberLines,
  parseFindings,
  sortFindings,
} from "./findings";

const ANSWER = `Here is what I found:

- [Low] line 3: the loop variable is never used. Fix: remove it.
- [High] line 9: user input goes straight into the SQL text, so someone can inject commands. Fix: use a parameter, like \`db.execute(q, (user_id,))\`.
- **[Medium]** lines 5-6: this divides by zero for an empty list.  Fix: return 0 when the list is empty.
- [High] line 1: a list as default value is shared between calls. Fix: use None.
- Critical line 2 and 4: something grave.
- Not a finding line 4: nothing.

Overall the code is short but risky.`;

test("reads findings in their usual shapes", () => {
  const f = parseFindings(ANSWER);
  assert.equal(f.length, 5);
  assert.deepEqual(f[0], { severity: "Low", label: "Low", from: 3, to: 3, problem: "the loop variable is never used", fix: "remove it." });
  assert.equal(f[1].fix, "use a parameter, like db.execute(q, (user_id,)).");
  assert.deepEqual([f[2].severity, f[2].from, f[2].to], ["Medium", 5, 6]);
  assert.deepEqual([f[4].severity, f[4].from, f[4].to], ["High", 2, 4]);
});

test("sorted by severity, then line; counts read plainly", () => {
  const sorted = sortFindings(parseFindings(ANSWER));
  assert.deepEqual(sorted.map((x) => x.severity), ["High", "High", "High", "Medium", "Low"]);
  assert.deepEqual(sorted.slice(0, 3).map((x) => x.from), [2, 1, 9]);
  assert.equal(countsText(sorted), "1 critical, 2 high, 1 medium, 1 low");
  assert.equal(countsText([]), "");
});

test("lines in code fences and prose are ignored", () => {
  assert.deepEqual(parseFindings("```\n- [High] line 1: x\n```\nNo issues found."), []);
  assert.deepEqual(parseFindings(""), []);
});

test("the request numbers the code and can be read back", () => {
  const code = "a = 1\nb = 2\n\nc = 3\n";
  assert.equal(numberLines(code), "1 | a = 1\n2 | b = 2\n3 | \n4 | c = 3");
  const req = composeReviewRequest(code, ["Bugs", "Security"], "Python");
  assert.match(req, /Look for: bugs, security/);
  assert.match(req, /- \[High\] line 12/);
  assert.deepEqual(codeFromRequest(req), ["a = 1", "b = 2", "", "c = 3"]);
  assert.equal(codeFromRequest("no code here"), null);
});

test("long code keeps its numbering aligned and survives the round trip", () => {
  const code = Array.from({ length: 12 }, (_, i) => `x${i}`).join("\n");
  assert.deepEqual(codeFromRequest(composeReviewRequest(code, [])), code.split("\n"));
});

test("the samples have code to review", () => {
  assert.equal(SAMPLES.length, 3);
  for (const s of SAMPLES) assert.ok(s.code.split("\n").length > 5);
});

// The shape the code reviewer's own instructions produce (the stand-in AI's text).
const STAND_IN = `## Review of https://github.com/acme/app/pull/7

### Summary
The change adds a new code path and updates the tests around it. It is small and readable.

### Strengths
- Clear naming and small functions.
- New behaviour has a test.

### Issues
- **Critical:** user input is passed to the database layer without validation in the new handler; add schema validation before the call.
- **Major:** the retry loop has no upper bound, so a failing dependency can hold requests open indefinitely.
- **Minor:** one error message exposes an internal path; log it and return a generic message.
- **Minor:** a constant is duplicated in two files.

### Suggestions
1. Add a maximum retry count with backoff.
2. Validate input at the boundary.`;

test("issues without line numbers are findings, in the agent's own words", () => {
  const r = parseReview(STAND_IN);
  assert.equal(r.findings.length, 4);
  assert.deepEqual(r.findings.map((f) => f.label), ["Critical", "Major", "Minor", "Minor"]);
  assert.deepEqual(r.findings.map((f) => f.severity), ["High", "Medium", "Low", "Low"]);
  assert.equal(r.findings[0].from, undefined);
  assert.match(r.findings[0].problem, /^user input is passed/);
  assert.equal(countsText(r.findings), "1 critical, 1 major, 2 minor");
  assert.equal(r.strengths.length, 2);
  assert.equal(r.suggestions.length, 2);
  assert.match(r.summary ?? "", /small and readable/);
});

test("bullets under Critical / Major / Minor headings are read", () => {
  const r = parseReview("### Critical\n- SQL is built from text. Fix: use a parameter.\n### Minor\n- Odd name on line 4.\n### Strengths\n- Tests exist.");
  assert.deepEqual(r.findings.map((f) => [f.label, f.from]), [["Critical", undefined], ["Minor", 4]]);
  assert.equal(r.findings[0].fix, "use a parameter.");
  assert.equal(r.strengths.length, 1);
});

test("plain bullets that only start with a severity word are not findings", () => {
  assert.deepEqual(parseReview("### Strengths\n- Low latency by design.\n- Major parts are tested.").findings, []);
  assert.deepEqual(parseReview("I could not read the pull request.").findings, []);
});

test("a line range is cut to the real number of lines", () => {
  assert.deepEqual(clampLines(1, 9999999999, 12), { from: 1, to: 12 });
  assert.deepEqual(clampLines(3, 5, 12), { from: 3, to: 5 });
  assert.equal(clampLines(30, 40, 12), null);
  assert.equal(clampLines(1, 3, 0), null);
});
