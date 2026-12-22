import assert from "node:assert/strict";
import { test } from "node:test";

import type { FinderAgent } from "@/lib/agent-finder";

import {
  MAP_ROOM_IDS,
  allowancePercent,
  askHref,
  missionState,
  exploredRooms,
  ownItems,
  relatedRooms,
  rightNowItems,
  shortText,
  suggestionsFor,
  timeAgo,
  workspaceItems,
} from "./logic";

const AGENTS: FinderAgent[] = [
  { slug: "fact-checker", name: "Fact Checker", description: "Checks claims on the web", is_builtin: true },
  { slug: "creative-writer", name: "Creative Writer", description: "Writes posts", is_builtin: true },
];

test("the map has thirteen rooms and Usage relates to all the others", () => {
  assert.equal(MAP_ROOM_IDS.length, 13);
  assert.equal(relatedRooms("usage").length, 12);
});

test("related rooms follow the design notes", () => {
  assert.deepEqual(relatedRooms("documents").includes("agents"), true);
  assert.deepEqual(relatedRooms("documents").includes("chat"), true);
  assert.deepEqual(relatedRooms("templates").includes("agents"), true);
  assert.deepEqual(relatedRooms("automations").includes("missions"), true);
  assert.deepEqual(relatedRooms("agents").includes("workflows"), true);
  assert.deepEqual(relatedRooms("guardrails").includes("agents"), true);
  assert.equal(relatedRooms("lab").includes("lab"), false);
});

test("a sentence gets the best agents and the mission offer last", () => {
  const out = suggestionsFor("is it true that the moon is made of cheese", AGENTS);
  assert.equal(out[0].kind, "agent");
  if (out[0].kind === "agent") assert.equal(out[0].slug, "fact-checker");
  assert.equal(out[out.length - 1].kind, "mission");
});

test("when nobody fits the offer is a mission and building an agent", () => {
  const out = suggestionsFor("qwertyuiop zxcvbnm", AGENTS);
  assert.deepEqual(
    out.map((s) => s.kind),
    ["mission", "build"],
  );
});

test("a one letter sentence suggests nothing", () => {
  assert.deepEqual(suggestionsFor("a", AGENTS), []);
});

test("links put the text in the address safely", () => {
  assert.equal(askHref("fact-checker", "a & b?"), "/agents/fact-checker?prompt=a%20%26%20b%3F");
});

test("short text cuts at a word and drops the demo marker", () => {
  assert.equal(shortText("[demo] Plan the launch"), "Plan the launch");
  const long = "word ".repeat(30);
  assert.ok(shortText(long).length <= 64);
  assert.ok(shortText(long).endsWith("..."));
});

test("mission states are plain words", () => {
  assert.equal(missionState("awaiting_approval").tone, "waiting");
  assert.equal(missionState("done").state, "Finished");
});

test("workspace: newest first, samples left out, one waiting mission goes first", () => {
  const items = workspaceItems(
    [
      { id: "a", goal: "Old finished mission", status: "done", created_at: "2026-12-01T10:00:00Z" },
      { id: "b", goal: "Waiting mission", status: "awaiting_approval", created_at: "2026-11-20T10:00:00Z" },
      { id: "s", goal: "[demo] invented", status: "done", created_at: "2026-12-20T10:00:00Z", sample: true },
    ],
    [
      { id: "c", preview: "What is new in AI?", created_at: "2026-12-10T10:00:00Z", answered: true },
      { id: "d", preview: "", title: "", created_at: "2026-12-11T10:00:00Z" },
    ],
  );
  assert.deepEqual(
    items.map((i) => i.key),
    ["m-b", "c-c", "m-a"],
  );
  assert.equal(items[1].href, "/chat?conversation=c");
});

test("three old waiting missions do not push everything else away", () => {
  const waiting = ["x", "y", "z"].map((id, i) => ({
    id,
    goal: `Waiting ${id}`,
    status: "awaiting_approval",
    created_at: `2026-11-2${i}T10:00:00Z`,
  }));
  const fresh = [
    { id: "n1", goal: "New one", status: "done", created_at: "2026-12-20T10:00:00Z" },
    { id: "n2", goal: "Newer one", status: "done", created_at: "2026-12-21T10:00:00Z" },
  ];
  assert.deepEqual(
    workspaceItems([...waiting, ...fresh], []).map((i) => i.key),
    ["m-z", "m-n2", "m-n1"],
  );
});

test("pick up: the visitor's own things, with the live state of their missions", () => {
  const items = ownItems(
    [
      { kind: "agent", id: "tea-guide", title: "Tea Guide", href: "/agents/tea-guide", at: 40 },
      { kind: "chat", id: "c", title: "What is a kettle?", href: "/chat?conversation=c", at: 30 },
      { kind: "mission", id: "m1", title: "Plan a trip", href: "/missions?run=m1", at: 20 },
      { kind: "document", id: "d", title: "Handbook", href: "/documents", at: 10 },
    ],
    [{ id: "m1", goal: "Plan a trip", status: "awaiting_approval", created_at: "2026-12-20T10:00:00Z" }],
  );
  assert.deepEqual(
    items.map((i) => [i.key, i.state]),
    [
      ["mission-m1", "Waiting for your OK"],
      ["agent-tea-guide", "Your agent"],
      ["chat-c", "Your question"],
    ],
  );
});

test("several documents show up as one card, the newest", () => {
  const doc = (id: string, at: number) => ({ kind: "document" as const, id, title: `File ${id}`, href: "/documents", at });
  const chat = { kind: "chat" as const, id: "c", title: "What is a kettle?", href: "/chat?conversation=c", at: 5 };
  assert.deepEqual(ownItems([doc("b", 30), doc("a", 20), chat], []).map((i) => i.title), ["File b", "What is a kettle?"]);
});

test("explored rooms: counts only rooms on the map and always names a next stop until all are seen", () => {
  assert.equal(exploredRooms([]).headline, "13 rooms to explore");
  assert.equal(exploredRooms([]).next?.id, "missions");
  const some = exploredRooms(["home", "missions", "agents", "changelog"]);
  assert.deepEqual(some.seen, ["missions", "agents"]);
  assert.equal(some.headline, "You have explored 2 of 13 rooms");
  assert.equal(some.next?.id, "lab");
  const all = exploredRooms(MAP_ROOM_IDS);
  assert.equal(all.headline, "You have explored all 13 rooms");
  assert.equal(all.next, null);
  // Every room is somebody's next stop at some point.
  for (const id of MAP_ROOM_IDS) assert.equal(exploredRooms(MAP_ROOM_IDS.filter((r) => r !== id)).next?.id, id);
});

test("time ago", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  assert.equal(timeAgo(now - 30_000, now), "just now");
  assert.equal(timeAgo(now - 3 * 60_000, now), "3 minutes ago");
  assert.equal(timeAgo(now - 26 * 3_600_000, now), "yesterday");
});

test("allowance percent needs a limit", () => {
  assert.equal(allowancePercent(120, 1000), 12);
  assert.equal(allowancePercent(5000, 1000), 100);
  assert.equal(allowancePercent(10, null), null);
});

test("right now leaves out what the API did not give", () => {
  assert.deepEqual(
    rightNowItems({ agentCount: 19, waiting: null, percent: null }).map((i) => i.text),
    ["19 agents ready"],
  );
  const all = rightNowItems({ agentCount: 1, waiting: 2, percent: 12 }).map((i) => i.text);
  assert.deepEqual(all, ["1 agent ready", "2 missions wait for your OK", "Today 12% of the shared allowance used"]);
});
