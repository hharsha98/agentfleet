import assert from "node:assert/strict";
import test from "node:test";

import {
  agoText,
  buildAnswerPrompt,
  displayName,
  exampleQuestions,
  filterGroups,
  firstWords,
  fmtBytes,
  groupByName,
  highlightSegments,
  libraryLine,
  normalizeKind,
  boldPieces,
  parseBlocks,
  parseSearchResponse,
  startFragment,
  endFragment,
  previewLines,
  queryTerms,
  readingTime,
  requestErrorMessage,
  scoreFit,
  scoreLabel,
  shorten,
  sortGroups,
  splitCitations,
  validateFile,
  type LibDoc,
} from "./logic";

function doc(over: Partial<LibDoc>): LibDoc {
  return {
    id: "1",
    filename: "a.md",
    size_bytes: 100,
    status: "ready",
    created_at: "2026-12-01T10:00:00Z",
    chunk_count: 2,
    kind: "text",
    ...over,
  };
}

test("normalizeKind trusts the API and guesses from the name otherwise", () => {
  assert.equal(normalizeKind("web", "x"), "web");
  assert.equal(normalizeKind(undefined, "Policy.PDF"), "pdf");
  assert.equal(normalizeKind("weird", "notes.md"), "text");
});

test("validateFile explains each refusal and accepts good files", () => {
  assert.equal(validateFile({ name: "a.txt", size: 10 }), null);
  assert.equal(validateFile({ name: "A.PDF", size: 10 }), null);
  assert.match(validateFile({ name: "a.docx", size: 10 }) ?? "", /not a PDF, TXT or MD/);
  assert.match(validateFile({ name: "a.txt", size: 0 }) ?? "", /empty/);
  assert.match(validateFile({ name: "a.md", size: 6 * 1024 * 1024 }) ?? "", /larger than 5 MB/);
  assert.equal(validateFile({ name: "a.md", size: 5 * 1024 * 1024 }), null);
});

test("fmtBytes and agoText", () => {
  assert.equal(fmtBytes(500), "500 B");
  assert.equal(fmtBytes(2048), "2.0 kB");
  assert.equal(fmtBytes(3 * 1024 * 1024), "3.0 MB");
  const now = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(agoText("2026-12-11T11:59:30Z", now), "just now");
  assert.equal(agoText("2026-12-11T11:15:00Z", now), "45 minutes ago");
  assert.equal(agoText("2026-12-11T11:00:00Z", now), "1 hour ago");
  assert.equal(agoText("2026-12-09T12:00:00Z", now), "2 days ago");
  assert.equal(agoText("garbage", now), "some time ago");
});

test("readingTime uses the passages when there are some", () => {
  assert.equal(readingTime(0, 100), "under a minute to read");
  assert.equal(readingTime(2, 10), "about 1 minute to read");
  assert.equal(readingTime(10, 10), "about 7 minutes to read");
});

test("shorten cuts at a word boundary and firstWords strips marks", () => {
  assert.equal(shorten("short"), "short");
  const long = "Write a very long prompt that keeps going and going and going until it is far too long to be a title";
  const s = shorten(long, 60);
  assert.ok(s.length <= 61 && s.endsWith("…") && !s.includes("  "));
  assert.equal(firstWords("## Refunds\n\nFailed sessions are refunded", 3), "Refunds Failed sessions…");
});

test("displayName drops extensions and separators", () => {
  assert.equal(displayName("city-bike-rules_riding.md"), "City bike rules riding");
  assert.equal(displayName("Report.PDF"), "Report");
  assert.equal(displayName("release-notes-2-4.md"), "Release notes 2.4");
  assert.equal(displayName("product-faq.md"), "Product FAQ");
  assert.equal(displayName("it-policy.md"), "IT policy");
  assert.equal(displayName("how-we-do-it.md"), "How we do it");
  assert.equal(displayName("Fresh-eyes pet policy.md"), "Fresh-eyes pet policy");
  assert.equal(displayName("plan-2026-12-01.txt"), "Plan 2026 12 01");
});

test("groupByName joins same names, newest first, and sort and filter work", () => {
  const groups = groupByName([
    doc({ id: "1", filename: "b.md", created_at: "2026-12-01T10:00:00Z" }),
    doc({ id: "2", filename: "A.md", created_at: "2026-12-02T10:00:00Z", chunk_count: 9 }),
    doc({ id: "3", filename: "b.md", created_at: "2026-12-03T10:00:00Z" }),
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.find((g) => g.key === "b.md")?.docs.map((d) => d.id), ["3", "1"]);
  assert.deepEqual(sortGroups(groups, "name").map((g) => g.name), ["A.md", "b.md"]);
  assert.equal(sortGroups(groups, "longest")[0].name, "A.md");
  assert.equal(sortGroups(groups, "newest")[0].name, "b.md");
  assert.equal(filterGroups(groups, " A.M ").length, 1);
  assert.equal(filterGroups(groups, "").length, 2);
});

test("libraryLine speaks plainly", () => {
  assert.match(libraryLine(0, 0), /Nothing here yet/);
  assert.equal(libraryLine(1, 1), "1 document, 1 passage. Your agents can use all of them.");
  assert.equal(libraryLine(5, 84), "5 documents, 84 passages. Your agents can use all of them.");
});

test("previewLines are steady for one seed and shorter for tiny documents", () => {
  assert.deepEqual(previewLines("x", 3), previewLines("x", 3));
  assert.ok(previewLines("x", 1).length < previewLines("x", 30).length);
  assert.ok(previewLines("x", 30).every((n) => n > 0.3 && n <= 1));
});

test("scoreLabel", () => {
  assert.equal(scoreLabel(0.82).label, "Very close");
  assert.equal(scoreLabel(0.55).label, "Related");
  assert.equal(scoreLabel(0.2).label, "Loosely related");
  assert.equal(scoreLabel(Number.NaN).label, "Loosely related");
});

test("queryTerms drops filler words and short words", () => {
  assert.deepEqual(queryTerms("How long do refunds take?"), ["long", "refunds", "take"]);
  assert.deepEqual(queryTerms("Is it OK"), []);
});

test("highlightSegments marks words that start with a query word and keeps the text intact", () => {
  const text = "Failed sessions are refunded within 5 business days.";
  const segs = highlightSegments(text, "refund");
  assert.equal(segs.map((s) => s.text).join(""), text);
  assert.ok(segs.some((s) => s.hit && s.text === "refunded"));
  assert.ok(!highlightSegments("unrefunded", "refund").some((s) => s.hit));
  assert.deepEqual(highlightSegments("hello", "is it"), [{ text: "hello", hit: false }]);
  assert.deepEqual(highlightSegments("", "refund"), []);
  const odd = highlightSegments("price (c++) rises", "c++ (price");
  assert.equal(odd.map((s) => s.text).join(""), "price (c++) rises");
});

test("parseSearchResponse tolerates junk, reads ordinal or chunk_index and sorts by score", () => {
  assert.deepEqual(parseSearchResponse(null), { results: [], tookMs: null });
  const parsed = parseSearchResponse({
    took_ms: 42,
    results: [
      { filename: "a.md", text: "low", score: 0.2, chunk_index: 1, document_id: "1" },
      { text: "high", score: 0.9, ordinal: 4 },
      { score: 0.5 },
      "nope",
    ],
  });
  assert.equal(parsed.tookMs, 42);
  assert.deepEqual(parsed.results.map((r) => r.text), ["high", "low"]);
  assert.equal(parsed.results[0].ordinal, 4);
  assert.equal(parsed.results[1].ordinal, 1);
  assert.equal(parsed.results[0].filename, "Unknown file");
});

test("requestErrorMessage covers busy, offline and detail cases", () => {
  assert.match(requestErrorMessage(429), /Wait a minute/);
  assert.match(requestErrorMessage(null), /could not reach/);
  assert.equal(requestErrorMessage(422, "That page has no text to read."), "That page has no text to read.");
  assert.match(requestErrorMessage(500, "boom"), /went wrong/);
  assert.match(requestErrorMessage(413), /5 MB/);
});

test("exampleQuestions prefer the sample packs and fall back to titles", () => {
  const withPacks = exampleQuestions([
    { filename: "coffee-shop-handbook-service.md", kind: "text" },
    { filename: "city-bike-rules-riding.md", kind: "text" },
    { filename: "team-holiday-policy-booking.md", kind: "text" },
    { filename: "extra.md", kind: "text" },
  ]);
  assert.equal(withPacks.length, 3);
  assert.match(withPacks[0], /espresso/);
  const titles = exampleQuestions([
    { filename: "Quarterly-plan.pdf", kind: "pdf" },
    { filename: "Example Domain", kind: "web" },
  ]);
  assert.deepEqual(titles, ["What does “Quarterly plan” say?", "What is the main point of “Example Domain”?"]);
  assert.deepEqual(exampleQuestions([]), []);
});

test("buildAnswerPrompt numbers the passages and forbids guessing", () => {
  const prompt = buildAnswerPrompt(" Why? ", [
    { filename: "a.md", text: "First\nline" },
    { filename: "b.md", text: "Second" },
  ]);
  assert.match(prompt, /ONLY the numbered passages/);
  assert.ok(prompt.startsWith("Why?\n"));
  assert.match(prompt, /\[1\] From "a\.md": First line/);
  assert.match(prompt, /\[2\] From "b\.md": Second/);
});

test("splitCitations finds marks in range and leaves other brackets alone", () => {
  const pieces = splitCitations("Refunds take 5 days [1]. Cards unblock in the app [2][9] see [0].", 2);
  assert.deepEqual(
    pieces.filter((p) => p.kind === "cite").map((p) => (p.kind === "cite" ? p.n : 0)),
    [1, 2],
  );
  assert.equal(
    pieces.map((p) => (p.kind === "text" ? p.text : "")).join(""),
    "Refunds take 5 days . Cards unblock in the app [9] see [0].",
  );
});

test("parseBlocks reads headings, lists and joined paragraphs", () => {
  const blocks = parseBlocks("# Title\n\nFirst line\nsecond line\n\n- one\n- two\n1. three");
  assert.deepEqual(blocks.map((b) => b.kind), ["h", "p", "li", "li", "li"]);
  assert.equal(blocks[1].text, "First line second line");
  assert.equal(blocks[0].level, 1);
});

test("boldPieces and startFragment", () => {
  assert.deepEqual(boldPieces("a **b** c"), [
    { text: "a ", bold: false },
    { text: "b", bold: true },
    { text: " c", bold: false },
  ]);
  assert.equal(startFragment("ng date, the difference"), "… date, the difference");
  assert.equal(startFragment("The start"), "The start");
  assert.equal(startFragment("# Heading"), "# Heading");
});

test("a passage never ends in half a word", () => {
  assert.equal(endFragment("Nobody needs to send a request.\n\nMembersh"), "Nobody needs to send a request. …");
  assert.equal(endFragment("Refunds take 5 days."), "Refunds take 5 days.");
  assert.equal(endFragment("Kettle"), "Kettle");
});

test("scoreFit lifts the label one step when the text shares the question's words", () => {
  const text = "The office kettle is descaled every second Friday by Marta.";
  const fit = scoreFit(0.24, "Who descales the kettle and how often?", text);
  assert.equal(fit.label, "Related");
  assert.equal(fit.tone, "related");
  assert.equal(fit.step, 2);
  const high = scoreFit(0.55, "Who descales the kettle and how often?", text);
  assert.equal(high.label, "Very close");
  assert.equal(high.step, 3);
});

test("scoreFit keeps an unrelated text loosely related", () => {
  const fit = scoreFit(0.24, "Who descales the kettle and how often?", "Parking is free on Sundays near the north gate.");
  assert.equal(fit.label, "Loosely related");
  assert.equal(fit.step, 1);
});
