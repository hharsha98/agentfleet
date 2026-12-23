import assert from "node:assert/strict";
import test from "node:test";

import {
  IDEAS,
  autoLinks,
  blockPositions,
  composeArchitectRequest,
  copiesFor,
  formatUsers,
  goodToKnow,
  normalizeSelection,
  sliderFromUsers,
  usersFromSlider,
  type BlockId,
} from "./blocks";

const pairs = (ids: BlockId[]) => autoLinks(ids).map((l) => `${l.from}>${l.to}`);

test("the classic chain links up", () => {
  const links = pairs(["web", "gateway", "backend", "db"]);
  assert.deepEqual(links, ["web>gateway", "gateway>backend", "backend>db"]);
});

test("login sits between the apps and the gateway", () => {
  const links = pairs(["web", "phone", "login", "gateway", "backend"]);
  assert.ok(links.includes("web>login"));
  assert.ok(links.includes("phone>login"));
  assert.ok(links.includes("login>gateway"));
  assert.ok(links.includes("gateway>backend"));
});

test("AI assistant links to search, and falls back to the database", () => {
  assert.ok(pairs(["backend", "ai", "search", "db"]).includes("ai>search"));
  assert.ok(pairs(["backend", "ai", "db"]).includes("ai>db"));
});

test("a backend with a cache reads through the cache", () => {
  const links = pairs(["backend", "cache", "db"]);
  assert.ok(links.includes("backend>cache"));
  assert.ok(links.includes("cache>db"));
  assert.ok(!links.includes("backend>db"));
});

test("removing blocks never leaves a link to a missing block", () => {
  for (const idea of IDEAS) {
    for (const drop of idea.blocks) {
      const kept = idea.blocks.filter((b) => b !== drop);
      for (const l of autoLinks(kept)) {
        assert.ok(kept.includes(l.from) && kept.includes(l.to), `${idea.id} without ${drop}: ${l.from}>${l.to}`);
        assert.notEqual(l.from, l.to);
      }
    }
  }
});

test("no duplicate links and an empty table has none", () => {
  for (const idea of IDEAS) {
    const p = pairs(idea.blocks);
    assert.equal(new Set(p).size, p.length);
  }
  assert.deepEqual(autoLinks([]), []);
});

test("without a backend the gateway is the hub", () => {
  const links = pairs(["web", "gateway", "ai", "db"]);
  assert.ok(links.includes("gateway>ai"));
});

test("selection keeps catalogue order and drops junk", () => {
  assert.deepEqual(normalizeSelection(["db", "web", "nope", "web"]), ["web", "db"]);
});

test("slider maps to friendly numbers on a log scale", () => {
  assert.equal(usersFromSlider(0), 100);
  assert.equal(usersFromSlider(1000), 10_000_000);
  const mid = usersFromSlider(500);
  assert.ok(mid > 20_000 && mid < 50_000, String(mid));
  for (let p = 0; p <= 1000; p += 50) {
    const u = usersFromSlider(p);
    assert.ok(u >= 100 && u <= 10_000_000);
    assert.equal(sliderFromUsers(u) >= p - 25 && sliderFromUsers(u) <= p + 25, true);
  }
});

test("users read nicely", () => {
  assert.equal(formatUsers(850), "850");
  assert.equal(formatUsers(12_000), "12,000");
  assert.equal(formatUsers(1_200_000), "1.2 million");
  assert.equal(formatUsers(10_000_000), "10 million");
});

test("copies follow the rule of thumb", () => {
  assert.equal(copiesFor(9_999), 1);
  assert.equal(copiesFor(10_000), 2);
  assert.equal(copiesFor(199_999), 2);
  assert.equal(copiesFor(200_000), 4);
  assert.equal(copiesFor(1_000_000), 8);
  assert.equal(copiesFor(10_000_000), 16);
});

test("good to know gives at most two hints and is deterministic", () => {
  const table = { blocks: ["web", "payments", "backend"] as BlockId[], users: 500_000, priorities: [] };
  const a = goodToKnow(table);
  const b = goodToKnow(table);
  assert.deepEqual(a, b);
  assert.ok(a.length <= 2);
  assert.equal(a[0].id, "pay-no-login");
  assert.ok(a.some((h) => h.id === "no-db"));
});

test("good to know reacts to the size of the crowd", () => {
  const small = goodToKnow({ blocks: ["backend", "db"], users: 500, priorities: [] });
  const big = goodToKnow({ blocks: ["backend", "db"], users: 500_000, priorities: [] });
  assert.equal(small.length, 0);
  assert.equal(big[0]?.id, "cache-saves-db");
});

test("an empty table has no hints", () => {
  assert.deepEqual(goodToKnow({ blocks: [], users: 1_000_000, priorities: ["uptime"] }), []);
});

test("the request lists blocks, scale and priorities and asks for the four things", () => {
  const text = composeArchitectRequest({
    idea: "A booking system",
    blocks: ["web", "backend", "db"],
    users: 20_000,
    priorities: ["uptime", "cost"],
  });
  assert.match(text, /A booking system/);
  assert.match(text, /People and apps: Web app/);
  assert.match(text, /Services: Backend/);
  assert.match(text, /Data: Database/);
  assert.match(text, /20,000 people/);
  assert.match(text, /Low cost and Never down|Never down and Low cost/);
  assert.match(text, /```mermaid/);
  assert.match(text, /risks/);
  assert.match(text, /build first/);
  assert.ok(!text.includes("—"));
});

test("the request still works with nothing picked", () => {
  const text = composeArchitectRequest({ idea: "", blocks: [], users: 100, priorities: [] });
  assert.match(text, /my idea/);
  assert.match(text, /not picked any building blocks/);
});

test("blocks stand in their own row, inside the canvas, and never on top of each other", () => {
  const all = IDEAS.flatMap((i) => i.blocks).filter((b, i, a) => a.indexOf(b) === i);
  const spots = blockPositions(all);
  assert.equal(Object.keys(spots).length, all.length);
  const items = Object.entries(spots);
  for (const [, s] of items) {
    assert.ok(s.x >= 10 && s.x <= 90 && s.y >= 5 && s.y <= 95);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [, a] = items[i];
      const [, b] = items[j];
      assert.ok(Math.abs(a.x - b.x) > 5 || Math.abs(a.y - b.y) > 5, `${items[i][0]} and ${items[j][0]} collide`);
    }
  }
  assert.ok(spots.web.y < spots.backend.y && spots.backend.y < spots.db.y);
});
