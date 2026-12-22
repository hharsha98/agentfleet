import assert from "node:assert/strict";
import test from "node:test";

import { BLOCKS, IDEAS, autoLinks, type BlockId } from "./blocks";
import { breakPart, requestStory } from "./simulate";

const ids = (selection: BlockId[]) => requestStory(selection).map((s) => s.id);

test("a request walks from the app through the door to the data", () => {
  assert.deepEqual(ids(["web", "login", "gateway", "backend", "cache", "db"]), ["web", "login", "gateway", "backend", "cache", "db"]);
});

test("every step of every idea follows a link that is really drawn", () => {
  for (const idea of IDEAS) {
    const links = autoLinks(idea.blocks);
    const story = requestStory(idea.blocks);
    assert.ok(story.length >= 6, idea.id);
    for (const step of story.slice(1)) {
      assert.ok(links.some((l) => l.from === step.from && l.to === step.id), `${idea.id}: ${step.from}>${step.id}`);
    }
    assert.equal(new Set(story.map((s) => s.id)).size, story.length, `${idea.id} visits a part twice`);
  }
});

test("without an app there is no request, and unreachable parts are left out", () => {
  assert.deepEqual(requestStory(["backend", "db"]), []);
  assert.deepEqual(ids(["web", "db"]), ["web"]);
});

test("the sentence depends on the neighbours", () => {
  const withCache = requestStory(["web", "backend", "cache", "db"]).find((s) => s.id === "db");
  const without = requestStory(["web", "backend", "db"]).find((s) => s.id === "db");
  assert.match(withCache?.text ?? "", /If it is not/);
  assert.equal(without?.text, "The Database looks it up.");
});

test("one backend breaks everything behind it, a second copy saves the day", () => {
  const small = breakPart(["web", "backend", "db"], "backend", 1_000);
  assert.equal(small.tone, "bad");
  assert.deepEqual(small.lost, ["db"]);
  const big = breakPart(["web", "backend", "db"], "backend", 200_000);
  assert.equal(big.tone, "fine");
  assert.deepEqual(big.lost, []);
  assert.match(big.text, /One of the 4 copies stops\. The other 3 take over/);
  assert.match(breakPart(["web", "backend"], "backend", 20_000).text, /The other one takes over/);
});

test("a broken cache only slows things down", () => {
  const out = breakPart(["web", "backend", "cache", "db"], "cache", 500);
  assert.equal(out.tone, "slow");
  assert.deepEqual(out.lost, []);
});

test("the queue keeps the work of broken background jobs", () => {
  assert.match(breakPart(["web", "backend", "queue", "jobs"], "jobs", 500).text, /nothing is lost/);
  assert.match(breakPart(["web", "backend", "jobs"], "jobs", 500).text, /are lost/);
});

test("one of two apps failing leaves the other way in", () => {
  assert.match(breakPart(["web", "phone", "backend"], "web", 500).text, /The Phone app still works/);
  assert.equal(breakPart(["web", "backend"], "web", 500).tone, "bad");
});

test("every part has an answer in every idea, and never lists itself as lost", () => {
  for (const idea of IDEAS) {
    for (const id of idea.blocks) {
      const out = breakPart(idea.blocks, id, idea.users);
      assert.ok(out.text.length > 20, `${idea.id}/${id}`);
      assert.ok(!out.lost.includes(id));
    }
  }
  for (const b of BLOCKS) assert.ok(breakPart(["web", b.id], b.id, 100).text.length > 20, b.id);
});
