import assert from "node:assert/strict";
import test from "node:test";

import { highlightFor, matchSourcesToSteps, urlKey, urlKeysIn } from "./source-match";

test("urlKey ignores protocol, www, trailing slash and fragment", () => {
  assert.equal(urlKey("https://www.Example.com/a/b/#top"), "example.com/a/b");
  assert.equal(urlKey("http://example.com/a/b"), "example.com/a/b");
  assert.equal(urlKey("https://example.com/search?q=x"), "example.com/search?q=x");
});

test("every youtube link form for one video shares a key", () => {
  const id = "A4p8AOu2rMM";
  const keys = [
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://m.youtube.com/watch?v=${id}&t=10s`,
    `https://www.youtube.com/shorts/${id}`,
  ].map(urlKey);
  assert.deepEqual(new Set(keys), new Set([`yt:${id}`]));
});

test("trailing punctuation does not change the key", () => {
  assert.equal(urlKey("https://example.com/page."), urlKey("https://example.com/page"));
});

test("urlKeysIn finds every url in free text and in a json preview", () => {
  const keys = urlKeysIn(
    'See https://a.com/x, and [link](https://b.org/y). {"url": "https://c.net/z"}',
  );
  assert.deepEqual([...keys].sort(), ["a.com/x", "b.org/y", "c.net/z"]);
});

const steps = [
  { id: 1, args: { url: "https://docs.example.com/guide" }, preview: "Read the guide." },
  {
    id: 2,
    preview:
      '[{"title":"One","url":"https://news.example.org/a"},{"title":"Two","url":"https://www.blog.dev/post/"}]',
  },
  { id: 3, preview: "Found video\n   https://www.youtube.com/watch?v=AAAAAAAAAAA" },
];

test("sources match the steps that really mention them", () => {
  const m = matchSourcesToSteps(steps, [
    "https://docs.example.com/guide/",
    "https://blog.dev/post",
    "https://youtu.be/AAAAAAAAAAA",
    "https://never-seen.example/",
  ]);
  assert.deepEqual(m.stepsBySource[urlKey("https://docs.example.com/guide")], [1]);
  assert.deepEqual(m.stepsBySource[urlKey("https://blog.dev/post")], [2]);
  assert.deepEqual(m.stepsBySource["yt:AAAAAAAAAAA"], [3]);
  assert.equal(m.stepsBySource[urlKey("https://never-seen.example/")], undefined);
  assert.deepEqual(m.sourcesByStep[2], [urlKey("https://blog.dev/post")]);
});

test("a step mentioning a source we did not list adds nothing", () => {
  const m = matchSourcesToSteps(steps, ["https://other.example/"]);
  assert.deepEqual(m.stepsBySource, {});
  assert.deepEqual(m.sourcesByStep, {});
});

test("highlightFor works from a source and from a step", () => {
  const m = matchSourcesToSteps(steps, ["https://news.example.org/a", "https://blog.dev/post"]);
  const fromSource = highlightFor(m, { kind: "source", key: urlKey("https://news.example.org/a") });
  assert.deepEqual([...fromSource.stepIds], [2]);
  assert.deepEqual([...fromSource.sourceKeys], [urlKey("https://news.example.org/a")]);
  const fromStep = highlightFor(m, { kind: "step", id: 2 });
  assert.deepEqual(
    [...fromStep.sourceKeys].sort(),
    [urlKey("https://blog.dev/post"), urlKey("https://news.example.org/a")].sort(),
  );
  assert.deepEqual([...fromStep.stepIds], [2]);
});

test("an unmatched source highlights no step, and no hover highlights nothing", () => {
  const m = matchSourcesToSteps(steps, ["https://never-seen.example/"]);
  const h = highlightFor(m, { kind: "source", key: urlKey("https://never-seen.example/") });
  assert.equal(h.stepIds.size, 0);
  assert.equal(highlightFor(m, null).sourceKeys.size, 0);
});

test("missing fields never crash the matcher", () => {
  assert.doesNotThrow(() => matchSourcesToSteps([{ id: 1 }], []));
  assert.doesNotThrow(() =>
    matchSourcesToSteps([{ id: 1, args: undefined, preview: undefined }], ["x"]),
  );
});
