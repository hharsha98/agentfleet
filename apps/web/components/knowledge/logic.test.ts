import assert from "node:assert/strict";
import test from "node:test";

import {
  askAgentHref,
  fileKind,
  fmtBytes,
  highlightSegments,
  parseSearchResponse,
  queryTerms,
  requestErrorMessage,
  scoreLabel,
  scorePercent,
  timeAgo,
  validateFile,
} from "./logic";

test("fileKind reads the extension case-insensitively", () => {
  assert.equal(fileKind("Policy.PDF"), "pdf");
  assert.equal(fileKind("notes.md"), "md");
  assert.equal(fileKind("a.txt"), "txt");
  assert.equal(fileKind("a.docx"), "other");
});

test("validateFile explains each refusal and accepts good files", () => {
  assert.equal(validateFile({ name: "a.txt", size: 10 }), null);
  assert.match(validateFile({ name: "a.docx", size: 10 }) ?? "", /not a \.txt/);
  assert.match(validateFile({ name: "a.txt", size: 0 }) ?? "", /empty/);
  assert.match(validateFile({ name: "a.md", size: 6 * 1024 * 1024 }) ?? "", /limit is 5 MB/);
  assert.equal(validateFile({ name: "a.md", size: 5 * 1024 * 1024 }), null);
});

test("fmtBytes and timeAgo", () => {
  assert.equal(fmtBytes(500), "500 B");
  assert.equal(fmtBytes(2048), "2.0 kB");
  assert.equal(fmtBytes(3 * 1024 * 1024), "3.0 MB");
  const now = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(timeAgo("2026-12-11T11:59:30Z", now), "just now");
  assert.equal(timeAgo("2026-12-11T11:15:00Z", now), "45m ago");
  assert.equal(timeAgo("2026-12-11T09:00:00Z", now), "3h ago");
  assert.equal(timeAgo("2026-12-09T12:00:00Z", now), "2d ago");
  assert.equal(timeAgo("garbage", now), "unknown time");
});

test("scoreLabel and scorePercent", () => {
  assert.equal(scoreLabel(0.82).label, "Close match");
  assert.equal(scoreLabel(0.55).label, "Related");
  assert.equal(scoreLabel(0.2).tone, "weak");
  assert.equal(scorePercent(0.8234), 82);
  assert.equal(scorePercent(2), 100);
  assert.equal(scorePercent(Number.NaN), 0);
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
});

test("highlightSegments with no usable words returns one plain segment", () => {
  assert.deepEqual(highlightSegments("hello", "is it"), [{ text: "hello", hit: false }]);
  assert.deepEqual(highlightSegments("", "refund"), []);
});

test("highlightSegments escapes regex characters in the question", () => {
  const segs = highlightSegments("price (c++) rises", "c++ (price");
  assert.equal(segs.map((s) => s.text).join(""), "price (c++) rises");
});

test("parseSearchResponse tolerates junk and sorts by score", () => {
  assert.deepEqual(parseSearchResponse(null), { results: [], tookMs: null });
  const parsed = parseSearchResponse({
    took_ms: 42,
    results: [
      { filename: "a.md", text: "low", score: 0.2, chunk_index: 1, document_id: "1" },
      { text: "high", score: 0.9 },
      { score: 0.5 },
      "nope",
    ],
  });
  assert.equal(parsed.tookMs, 42);
  assert.deepEqual(
    parsed.results.map((r) => r.text),
    ["high", "low"],
  );
  assert.equal(parsed.results[0].filename, "Unknown file");
});

test("askAgentHref encodes the prompt", () => {
  const href = askAgentHref("  Can I get my money back? ");
  assert.ok(href.startsWith("/chat?agent=deep-research&prompt="));
  assert.equal(
    decodeURIComponent(href.split("prompt=")[1]),
    "Use search_documents to answer: Can I get my money back?",
  );
});

test("requestErrorMessage covers busy, offline and detail cases", () => {
  assert.match(requestErrorMessage(429), /busy/);
  assert.match(requestErrorMessage(null), /could not reach/);
  assert.equal(requestErrorMessage(413, "File too large (max 5 MB)"), "File too large (max 5 MB)");
  assert.match(requestErrorMessage(500, "boom"), /went wrong/);
});
