import assert from "node:assert/strict";
import test from "node:test";

import {
  INITIAL_VOICE_STATE,
  isTap,
  levelFromRms,
  limitForSpeech,
  mapMicError,
  mapRecognitionError,
  rmsFromBytes,
  smoothLevel,
  splitSentences,
  stripForSpeech,
  toolStepText,
  transcriptToText,
  voiceReducer,
  type VoiceEvent,
  type VoiceState,
} from "./speech-logic";

test("stripForSpeech removes markdown noise", () => {
  const md = "## Title\n\n**Bold** and *soft* text with `code` and [a link](https://x.io) [1].\n\n- one\n- two";
  const out = stripForSpeech(md);
  assert.ok(!out.includes("*"));
  assert.ok(!out.includes("#"));
  assert.ok(!out.includes("http"));
  assert.ok(!out.includes("[1]"));
  assert.ok(out.includes("Bold and soft text with code and a link"));
  assert.ok(out.includes("one\ntwo"));
});

test("stripForSpeech drops fenced code and bare urls", () => {
  const out = stripForSpeech("Before\n```js\nconst a = 1;\n```\nAfter https://example.com/x done");
  assert.ok(!out.includes("const"));
  assert.ok(!out.includes("example.com"));
  assert.ok(out.includes("Before"));
  assert.ok(out.includes("After"));
});

test("splitSentences splits on . ! ? and line breaks", () => {
  assert.deepEqual(splitSentences("Hello there. How are you? Great!"), [
    "Hello there.",
    "How are you?",
    "Great!",
  ]);
  assert.deepEqual(splitSentences("First line\nSecond line"), ["First line", "Second line"]);
});

test("splitSentences keeps decimals, abbreviations and initials together", () => {
  assert.deepEqual(splitSentences("The price is 3.5 euros. Ask Dr. Smith, e.g. tomorrow."), [
    "The price is 3.5 euros.",
    "Ask Dr. Smith, e.g. tomorrow.",
  ]);
  assert.deepEqual(splitSentences("Written by J. Smith. Done."), ["Written by J. Smith.", "Done."]);
});

test("splitSentences keeps a closing quote with its sentence and handles empty text", () => {
  assert.deepEqual(splitSentences('He said "stop." Then left.'), ['He said "stop."', "Then left."]);
  assert.deepEqual(splitSentences(""), []);
  assert.deepEqual(splitSentences("   \n  "), []);
  assert.deepEqual(splitSentences("no end punctuation"), ["no end punctuation"]);
});

test("limitForSpeech keeps whole sentences within the budget, at least one", () => {
  const s = ["aaaa", "bbbb", "cccc"];
  assert.deepEqual(limitForSpeech(s, 9), ["aaaa", "bbbb"]);
  assert.deepEqual(limitForSpeech(s, 1), ["aaaa"]);
  assert.deepEqual(limitForSpeech([], 10), []);
  assert.deepEqual(limitForSpeech(s, 100), s);
});

test("rmsFromBytes: silence is 0, a loud wave is large", () => {
  assert.equal(rmsFromBytes(new Uint8Array(64).fill(128)), 0);
  assert.equal(rmsFromBytes([]), 0);
  const loud = Uint8Array.from({ length: 64 }, (_, i) => (i % 2 ? 255 : 0));
  assert.ok(rmsFromBytes(loud) > 0.9);
});

test("levelFromRms removes the noise floor and caps at 1", () => {
  assert.equal(levelFromRms(0), 0);
  assert.equal(levelFromRms(0.005), 0);
  assert.equal(levelFromRms(Number.NaN), 0);
  assert.equal(levelFromRms(0.5), 1);
  const mid = levelFromRms(0.1);
  assert.ok(mid > 0.3 && mid < 0.7);
});

test("smoothLevel rises faster than it falls and settles to 0", () => {
  const up = smoothLevel(0, 1);
  const down = 1 - smoothLevel(1, 0);
  assert.ok(up > down);
  let v = 1;
  for (let i = 0; i < 80; i++) v = smoothLevel(v, 0);
  assert.equal(v, 0);
  assert.ok(smoothLevel(0.5, 5) <= 1);
});

test("error mapping", () => {
  assert.equal(mapRecognitionError("not-allowed"), "denied");
  assert.equal(mapRecognitionError("service-not-allowed"), "blocked");
  assert.equal(mapRecognitionError("audio-capture"), "no-mic");
  assert.equal(mapRecognitionError("no-speech"), "no-speech");
  assert.equal(mapRecognitionError("network"), "network");
  assert.equal(mapRecognitionError("aborted"), null);
  assert.equal(mapRecognitionError("weird"), "failed");
  assert.equal(mapMicError("NotAllowedError"), "denied");
  assert.equal(mapMicError("NotFoundError"), "no-mic");
  assert.equal(mapMicError("AbortError"), "failed");
});

test("toolStepText speaks plainly and clips long input", () => {
  assert.equal(toolStepText("web_search", { query: "gas prices" }), 'Searching the web for "gas prices"');
  assert.equal(toolStepText("web_search", {}), "Searching the web");
  assert.equal(toolStepText("fetch_url", { url: "https://example.com/a" }), "Reading example.com/a");
  assert.equal(toolStepText("mystery_tool", undefined), "Using the mystery tool tool");
  const long = toolStepText("web_search", { query: "x".repeat(200) });
  assert.ok(long.length < 90);
});

function run(events: VoiceEvent[], from: VoiceState = INITIAL_VOICE_STATE): VoiceState {
  return events.reduce(voiceReducer, from);
}

test("voiceReducer: happy path ready > listening > thinking > speaking > ready", () => {
  let s = run([{ type: "listen" }]);
  assert.equal(s.phase, "listening");
  s = run([{ type: "interim", text: "hello wor" }], s);
  assert.equal(s.interim, "hello wor");
  s = run([{ type: "heard", text: "hello world" }], s);
  assert.equal(s.phase, "thinking");
  s = run([{ type: "reply", speak: true }], s);
  assert.equal(s.phase, "speaking");
  s = run([{ type: "spoken" }], s);
  assert.equal(s.phase, "ready");
  assert.equal(s.error, null);
});

test("voiceReducer: reply without speech goes straight to ready", () => {
  const s = run([{ type: "listen" }, { type: "heard", text: "x" }, { type: "reply", speak: false }]);
  assert.equal(s.phase, "ready");
});

test("voiceReducer: heard nothing returns to ready, cancel works from every phase", () => {
  assert.equal(run([{ type: "listen" }, { type: "heard-nothing" }]).phase, "ready");
  for (const events of [
    [{ type: "listen" }],
    [{ type: "listen" }, { type: "heard", text: "x" }],
    [{ type: "listen" }, { type: "heard", text: "x" }, { type: "reply", speak: true }],
  ] as VoiceEvent[][]) {
    assert.equal(run([...events, { type: "cancel" }]).phase, "ready");
  }
});

test("voiceReducer: failure keeps the error, a new listen clears it", () => {
  let s = run([{ type: "listen" }, { type: "fail", error: "denied" }]);
  assert.equal(s.phase, "ready");
  assert.equal(s.error, "denied");
  s = run([{ type: "listen" }], s);
  assert.equal(s.phase, "listening");
  assert.equal(s.error, null);
});

test("voiceReducer ignores events from the wrong phase", () => {
  assert.equal(run([{ type: "heard", text: "x" }]).phase, "ready");
  assert.equal(run([{ type: "reply", speak: true }]).phase, "ready");
  assert.equal(run([{ type: "spoken" }]).phase, "ready");
  const thinking = run([{ type: "listen" }, { type: "heard", text: "x" }]);
  assert.equal(run([{ type: "listen" }], thinking).phase, "thinking");
});

test("voiceReducer: a typed question goes ready > thinking, but not mid-turn", () => {
  const s = run([{ type: "typed", text: "hi" }]);
  assert.equal(s.phase, "thinking");
  assert.equal(run([{ type: "typed", text: "again" }], s).interim, "hi");
  const listening = run([{ type: "listen" }]);
  assert.equal(run([{ type: "typed", text: "x" }], listening).phase, "listening");
});

test("isTap: a quick release is a tap, a long hold is not", () => {
  assert.equal(isTap(1000, 1200), true);
  assert.equal(isTap(1000, 1600), false);
});

test("transcriptToText labels each turn", () => {
  const text = transcriptToText(
    [
      { id: 1, role: "you", text: "Hi" },
      { id: 2, role: "agent", text: "Hello" },
    ],
    "Deep Research",
  );
  assert.equal(text, "You: Hi\n\nDeep Research: Hello");
});
