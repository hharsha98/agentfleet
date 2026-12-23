import assert from "node:assert/strict";
import test from "node:test";

import { extractSources, sourcesFromData, summarizeToolResult } from "./tool-meta";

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

test("a tool without a connection says so in plain words", () => {
  assert.equal(
    summarizeToolResult("push_to_crm", "CRM is not configured (set HUBSPOT_ACCESS_TOKEN). Contact that would have been pushed: {}"),
    "The CRM is not connected here, so nothing was saved",
  );
  assert.equal(summarizeToolResult("push_to_crm", "Contact created"), "Saved to the CRM");
  assert.equal(summarizeToolResult("send_slack", "Slack is not configured (set SLACK_WEBHOOK_URL)."), "Slack is not connected here, so nothing was posted");
});

test("an address inside a code block is not a source", () => {
  const answer = [
    "See [the report](https://example.org/report).",
    "```vega-lite",
    '{"$schema": "https://vega.github.io/schema/vega-lite/v5.json"}',
    "```",
    "More at https://example.com/more.",
    "~~~",
    "curl https://internal.example/code",
  ].join("\n");
  assert.deepEqual(extractSources([], answer).map((s) => s.url), ["https://example.org/report", "https://example.com/more"]);
});

test("a link called Link gives the source no title, a named one does", () => {
  const answer = "A review ([Link](https://example.org/articles/77)) and [Cohort studies explained](https://example.org/cohort).";
  assert.deepEqual(extractSources([], answer).map((s) => s.title), [undefined, "Cohort studies explained"]);
  // Neither is a second address a title, and a stray dash is not part of a name.
  const messy = "At [https://other.example/ct2/list](https://example.org/registration_guide), see [- Overview \u2013 Trials](https://example.org/o)";
  assert.deepEqual(extractSources([], messy).map((s) => s.title), [undefined, "Overview \u2013 Trials"]);
  assert.deepEqual(extractSources(["https://a.example/one https://b.example/two"], "").map((s) => s.title), [undefined, undefined]);
  // The name can come later, from a second mention.
  const twice = "See [here](https://example.org/r). Again: [The yearly report](https://example.org/r)";
  assert.deepEqual(extractSources([], twice).map((s) => s.title), ["The yearly report"]);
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

test("complete data gives exact summaries and richer sources", async () => {
  assert.equal(
    summarizeToolResult(
      "sql_query",
      "{cut",
      { kind: "table", columns: ["region", "revenue"], rows: [["N", 1]], row_count: 14, truncated: false },
    ),
    "Got 14 rows: region, revenue",
  );
  const data = {
    kind: "links" as const,
    items: [{ title: "Report", url: "https://www.example.org/r", snippet: "A long passage." }],
  };
  assert.equal(summarizeToolResult("web_search", "[cut", data), "Found 1 result from example.org");
  const [s] = extractSources(["https://www.example.org/r/"], "", sourcesFromData([data]));
  assert.equal(s.title, "Report");
  assert.equal(s.snippet, "A long passage.");
  assert.equal(extractSources(["https://www.example.org/r"], "", sourcesFromData([data])).length, 1);
});
