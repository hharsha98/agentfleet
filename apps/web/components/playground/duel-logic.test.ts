import assert from "node:assert/strict";
import { test } from "node:test";

import {
  addVote,
  blindOrder,
  clockText,
  creativityWord,
  duelTitle,
  duelVerdict,
  EMPTY_SCORE,
  finishedFirst,
  IDLE_LANE,
  laneAnswered,
  laneElapsedMs,
  laneErrorText,
  maxTokensFor,
  modelFace,
  otherThan,
  parseScore,
  pickTwo,
  scoreSentence,
  type Lane,
} from "./duel-logic";

const usage = { tokens_in: 1, tokens_out: 2, cost_usd: 0, latency_ms: 10 };
const done = (endedAt: number): Lane => ({ status: "done", output: "hi", usage, error: null, startedAt: 1000, endedAt });

test("length and creativity are in words", () => {
  assert.equal(maxTokensFor("short"), 150);
  assert.equal(maxTokensFor("open"), null);
  assert.equal(creativityWord(0.2), "Careful");
  assert.equal(creativityWord(0.7), "Balanced");
  assert.equal(creativityWord(1.4), "Creative");
});

test("a model gets a readable name and a provider", () => {
  assert.deepEqual(modelFace("local/rig-large-smart"), { id: "local/rig-large-smart", name: "Rig Large Smart", provider: "this copy of the app", free: false });
  assert.equal(modelFace("gpt-x").provider, "the built-in provider");
  assert.equal(modelFace("a/b:free").free, true);
});

test("two models are never the same twice", () => {
  assert.equal(pickTwo(["a"]), null);
  assert.equal(pickTwo(["a", "a"]), null);
  for (const r of [0, 0.3, 0.6, 0.99]) {
    const pair = pickTwo(["a", "b", "c"], ["a", "b"], () => r);
    assert.ok(pair && pair[0] !== pair[1]);
    assert.ok(pair.includes("c"), "a surprise brings a model that was not there");
  }
  assert.deepEqual(pickTwo(["a", "b"], ["a", "b"], () => 0.9)?.sort(), ["a", "b"]);
  assert.equal(otherThan(["a", "b"], "a"), "b");
  assert.equal(otherThan(["a"], "a"), "a");
  assert.equal(blindOrder(() => 0.2), "keep");
  assert.equal(blindOrder(() => 0.8), "swap");
});

test("the lane clock and who finished first", () => {
  const running: Lane = { ...IDLE_LANE, status: "running", startedAt: 1000 };
  assert.equal(laneElapsedMs(running, 2800), 1800);
  assert.equal(laneElapsedMs(done(2500), 9999), 1500);
  assert.equal(laneElapsedMs(IDLE_LANE, 5000), 0);
  assert.equal(clockText(1800), "1.8 s");
  assert.equal(finishedFirst(done(2000), done(3000)), "a");
  assert.equal(finishedFirst(done(3000), done(2000)), "b");
  assert.equal(finishedFirst(done(2000), done(2000)), null);
  assert.equal(finishedFirst(done(2000), { ...IDLE_LANE, status: "error", error: "x" }), null);
  assert.equal(laneAnswered(done(2000)), true);
  assert.equal(laneAnswered({ ...done(2000), output: "" }), false);
});

test("the middle of the arena says who is ahead", () => {
  const run = { ...IDLE_LANE, status: "running" as const, startedAt: 0 };
  const end = (at: number) => ({ ...IDLE_LANE, status: "done" as const, output: "x", startedAt: 0, endedAt: at });
  const bad = { ...IDLE_LANE, status: "error" as const, error: "x" };
  assert.equal(duelVerdict(run, run, "One", "Two").note, "Both are thinking");
  assert.equal(duelVerdict(run, end(500), "One", "Two").note, "Two is done. Waiting for One.");
  assert.equal(duelVerdict(run, bad, "One", "Two").note, "Waiting for One");
  assert.deepEqual(duelVerdict(end(1400), end(600), "One", "Two"), { headline: "Two was faster", note: "By 0.8 seconds. Now read both." });
  assert.equal(duelVerdict(end(600), end(600), "One", "Two").headline, "Both at the same time");
  assert.equal(duelVerdict(bad, end(600), "One", "Two").headline, "One could not answer");
  assert.equal(duelVerdict(bad, bad, "One", "Two").headline, "Neither could answer");
});

test("who was faster compares how long each took, not when each ended", () => {
  // Side A was run again later: it ended last but took the shortest time.
  const again: Lane = { ...done(9000), startedAt: 8500 };
  const first: Lane = { ...done(2000), startedAt: 1000 };
  assert.equal(finishedFirst(again, first), "a");
});

test("errors say what happened in plain words", () => {
  assert.match(laneErrorText(429, "x", null), /busy|moment|limit/i);
  assert.equal(laneErrorText(502, "That model is busy right now.", null), "That model is busy right now.");
  assert.equal(laneErrorText(500, undefined, null), "Something went wrong on our side.");
  assert.equal(laneErrorText(503, undefined, null), "This model could not answer right now.");
});

test("votes count for the models, whichever lane they were in", () => {
  let s = addVote(EMPTY_SCORE, "a", "m1", "m2");
  s = addVote(s, "both", "m1", "m2");
  s = addVote(s, "b", "m2", "m1");
  s = addVote(s, "neither", "m1", "m2");
  assert.equal(s.duels, 4);
  assert.equal(s.played.m1, 4);
  assert.equal(s.wins.m1, 3);
  assert.equal(s.wins.m2, 1);
  assert.equal(scoreSentence(s, "m1"), "M1 has won 3 of its 4 duels here.");
  assert.equal(scoreSentence(s, "unknown"), null);
  assert.equal(scoreSentence(addVote(EMPTY_SCORE, "a", "x", "y"), "x"), "X has won 1 of its 1 duel here.");
});

test("a damaged score in the browser gives an empty one", () => {
  assert.deepEqual(parseScore(null), EMPTY_SCORE);
  assert.deepEqual(parseScore("not json"), EMPTY_SCORE);
  assert.deepEqual(parseScore(JSON.stringify({ duels: 2, wins: { a: 1, b: "x" }, played: { a: 2 } })), { duels: 2, wins: { a: 1, b: 0 }, played: { a: 2 } });
});

test("saved duels get a short title", () => {
  assert.equal(duelTitle("", "  My own name "), "My own name");
  assert.equal(duelTitle("Explain how a fridge works", ""), "Explain how a fridge works");
  const long = duelTitle("word ".repeat(30), "");
  assert.ok(long.length <= 60 && !long.endsWith(" "));
  assert.equal(duelTitle("", ""), "Untitled duel");
});
