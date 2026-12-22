import assert from "node:assert/strict";
import test from "node:test";

import { namesNothing, pageName } from "./page-name";

test("a web address without a title reads like a page", () => {
  assert.equal(pageName("https://en.wikipedia.org/wiki/Eiffel_Tower"), "Eiffel Tower");
  assert.equal(pageName("https://fluid.ai/blogs/single-agent-vs-multi-agent-ai-systems"), "Single agent vs multi agent ai systems");
  assert.equal(pageName("https://example.com/docs/getting-started.html?utm=1#top"), "Getting started");
  assert.equal(pageName("https://de.wikipedia.org/wiki/Stra%C3%9Fe"), "Straße");
});

test("numbers and empty words are skipped, the website is the last resort", () => {
  assert.equal(pageName("https://news.example.com/battery-prices-fall/12345678"), "Battery prices fall");
  assert.equal(pageName("https://www.example.com/en/blog/"), "example.com");
  assert.equal(pageName("https://www.example.com/"), "example.com");
  assert.equal(pageName("not an address"), "not an address");
  assert.equal(pageName("https://example.com/%E0%A4%A"), "example.com");
});

test("a link word is not the name of a page", () => {
  for (const word of ["Link", "Watch", "here", "Click here", "Read more", "Source", "[1]", "2", "Watch on YouTube", "View article", "YouTube", "https://example.org/a", ""]) {
    assert.equal(namesNothing(word), true, word);
  }
  for (const name of ["Eiffel Tower", "Watch your blood pressure", "LangGraph 101", "Reading more in 2026", "Here Comes the Sun", "PMC1116441"]) {
    assert.equal(namesNothing(name), false, name);
  }
});
