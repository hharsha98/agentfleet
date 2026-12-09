import assert from "node:assert/strict";
import test from "node:test";

import { summarizeToolResult } from "./tool-meta";

test("web_search names up to three distinct domains, even from truncated JSON", () => {
  const preview =
    '[{"title": "Top 13", "url": "https://www.aimultiple.com/agentic-frameworks", "snippet": "a"}, ' +
    '{"title": "B", "url": "https://ibm.com/think/x", "snippet": "b"}, ' +
    '{"title": "C", "url": "https://ibm.com/other", "snippet": "c"}, ' +
    '{"title": "D", "url": "https://langchain.com/", "snippet": "d"}, ' +
    '{"title": "E", "url": "https://fourth.example.org/", "snip';
  assert.equal(
    summarizeToolResult("web_search", preview),
    "Found results from aimultiple.com, ibm.com, langchain.com",
  );
  assert.equal(summarizeToolResult("web_search", '[{"title": "no links"}]'), "Got search results");
});

test("search_documents names documents with a +N more counter", () => {
  assert.equal(
    summarizeToolResult("search_documents", '[{"document": "zephyr-policy.txt", "chunk": 0, "text": "Zeph'),
    "Found passages in zephyr-policy.txt",
  );
  assert.equal(
    summarizeToolResult(
      "search_documents",
      '[{"document": "a.txt"}, {"document": "b.txt"}, {"document": "a.txt"}, {"document": "c.txt"}]',
    ),
    "Found passages in a.txt and b.txt +1 more",
  );
});

test("sql_query reports rows and columns, tolerating truncation", () => {
  assert.equal(
    summarizeToolResult("sql_query", '{"columns": ["region", "total_sales"], "rows": [["EU", 1]], "row_count": 4}'),
    "Got 4 rows: region, total_sales",
  );
  assert.equal(summarizeToolResult("sql_query", '{"columns": ["n"], "rows": [[1]], "row_count": 1}'), "Got 1 row: n");
  assert.equal(
    summarizeToolResult("sql_query", '{"columns": ["region", "total_sales"], "rows": [["EU", 1], ["US'),
    "Got query results: region, total_sales",
  );
});

test("other tools fall back to the first line, empty to Done", () => {
  assert.equal(
    summarizeToolResult("fetch_url", "Could not read page: the site answered 404\nmore"),
    "Could not read page: the site answered 404",
  );
  assert.equal(summarizeToolResult("web_search", ""), "Done");
  assert.equal(summarizeToolResult(undefined, undefined), "Done");
});

test("a read page shows its first real sentence, not a menu word", () => {
  const page = "Build\nDocs\nLangChain is the platform for agent engineering, used by many teams.\nMore";
  assert.equal(
    summarizeToolResult("fetch_url", page),
    "Read: LangChain is the platform for agent engineering, used by many teams.",
  );
  assert.equal(summarizeToolResult("fetch_url", "Build\nDocs"), "Read the page");
});
