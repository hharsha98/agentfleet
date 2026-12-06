// Browser-free unit test: node:test + react-dom/server, run via `npm run test:unit`.
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MessageMarkdown } from "./message-markdown";

const html = (text: string) => renderToStaticMarkup(<MessageMarkdown text={text} />);

test("bold becomes <strong>", () => {
  assert.match(html("**Key** findings"), /<strong[^>]*>Key<\/strong> findings/);
});

test("dash list becomes <ul> with two <li>", () => {
  const out = html("- one\n- two");
  assert.match(out, /<ul[ >]/);
  assert.equal((out.match(/<li[ >]/g) ?? []).length, 2);
});

test("### becomes a heading", () => {
  assert.match(html("### Title"), /<h3[^>]*>Title<\/h3>/);
});

test("raw <script> is not rendered as a tag", () => {
  const out = html("<script>alert(1)</script>");
  assert.doesNotMatch(out, /<script/i);
});

test("javascript: links get no javascript: href", () => {
  const out = html("[x](javascript:alert(1))");
  assert.doesNotMatch(out, /href="javascript:/i);
});

test("https links open in a new tab safely", () => {
  const out = html("[x](https://example.com)");
  assert.match(out, /href="https:\/\/example\.com"/);
  assert.match(out, /target="_blank"/);
  assert.match(out, /rel="noopener noreferrer"/);
});

test("GFM table renders a <table>", () => {
  const out = html("| a | b |\n|---|---|\n| 1 | 2 |");
  assert.match(out, /<table[ >]/);
  assert.match(out, /<td[^>]*>1<\/td>/);
});

test("fenced code stays a scrollable <pre>", () => {
  assert.match(html("```\nx = 1\n```"), /<pre[^>]*overflow-x-auto/);
});

test("images are shown as a link, never loaded", () => {
  const out = html("![chart](https://example.com/x.png)");
  assert.doesNotMatch(out, /<img/i);
  assert.match(out, /<a[^>]*href="https:\/\/example\.com\/x\.png"[^>]*>Image: chart<\/a>/);
});
