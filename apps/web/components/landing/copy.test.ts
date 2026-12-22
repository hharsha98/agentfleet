import assert from "node:assert/strict";
import test from "node:test";

import { agentGroup, CUSTOM_GROUP } from "@/lib/studio-presets";
import { softLineFor } from "@/lib/studio-copy";

import {
  AGENT_COUNT,
  PICKER_ROOMS,
  ROOM_EXAMPLES,
  STATS,
  capitalize,
  numberWord,
  orbitCaption,
  pickerTitle,
} from "./copy";
import { ROSTER, rosterGroups } from "./roster-data";

test("numberWord spells small numbers and falls back to digits", () => {
  assert.equal(numberWord(13), "thirteen");
  assert.equal(numberWord(17), "seventeen");
  assert.equal(numberWord(9), "nine");
  assert.equal(numberWord(40), "40");
  assert.equal(capitalize("nine"), "Nine");
});

test("the picker covers every room except Home and What's new", () => {
  assert.ok(PICKER_ROOMS.every((r) => r.id !== "home" && r.id !== "changelog"));
  assert.equal(PICKER_ROOMS.length, 13);
  assert.equal(pickerTitle(), "Thirteen rooms. Something is running in each.");
});

test("every room has an example of at most twelve plain words", () => {
  for (const room of PICKER_ROOMS) {
    const line = ROOM_EXAMPLES[room.id as keyof typeof ROOM_EXAMPLES];
    assert.ok(line, `no example for ${room.id}`);
    assert.ok(line.split(/\s+/).length <= 12, `too long: ${line}`);
    assert.ok(!/[—–!]|->|→|·/.test(line), `bad character in: ${line}`);
  }
});

test("the numbers strip has five numbers and the room count follows the data", () => {
  assert.equal(STATS.length, 5);
  assert.equal(STATS[0].value, String(AGENT_COUNT));
  assert.equal(STATS[1].value, String(PICKER_ROOMS.length));
  assert.ok(STATS.every((s) => !/\d\s?ms\b|p95/.test(s.label)));
});

test("the orbit caption says something at rest and names the agent when pointed at", () => {
  assert.equal(orbitCaption(9, null), "Nine of the seventeen specialists. Point at one to meet it.");
  assert.equal(
    orbitCaption(9, { name: "Deep Research", line: softLineFor("deep-research") }),
    "Deep Research. Looks it up and shows its sources.",
  );
});

test("the roster has seventeen agents, each with its own line and a real group", () => {
  assert.equal(ROSTER.length, AGENT_COUNT);
  assert.equal(new Set(ROSTER.map((a) => a.slug)).size, AGENT_COUNT);
  for (const a of ROSTER) {
    assert.notEqual(softLineFor(a.slug), softLineFor("not-a-real-agent"), `no line for ${a.slug}`);
    assert.notEqual(agentGroup(a.slug), CUSTOM_GROUP, `no group for ${a.slug}`);
  }
  const groups = rosterGroups();
  assert.equal(groups.reduce((n, g) => n + g.agents.length, 0), AGENT_COUNT);
  assert.deepEqual(groups.map((g) => g.label), ["Research", "Market", "Writing", "Data", "Engineering", "Operations"]);
});
