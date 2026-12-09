import assert from "node:assert/strict";
import { test } from "node:test";

import { createFrameParser, friendlyError, normalizeFrame } from "./chat-stream";

test("frames split across chunks are reassembled", () => {
  const p = createFrameParser();
  const line = 'data: {"type":"token","content":"Hel"}\n\n';
  assert.deepEqual(p.push(line.slice(0, 12)), []);
  assert.deepEqual(p.push(line.slice(12)), [{ type: "token", content: "Hel" }]);
});

test("several frames in one chunk, CRLF tolerated", () => {
  const p = createFrameParser();
  const out = p.push(
    'data: {"type":"tool_call","name":"web_search","arguments":{"query":"x"}}\r\n\r\n' +
      'data: {"type":"tool_result","name":"web_search","preview":"Found 2"}\r\n\r\n',
  );
  assert.equal(out.length, 2);
  assert.equal(out[0].type, "tool_call");
  assert.equal(out[1].type, "tool_result");
});

test("unknown types and malformed JSON are ignored", () => {
  const p = createFrameParser();
  const out = p.push(
    'data: {"type":"mystery"}\n\ndata: {not json}\n\n: comment\n\ndata: {"type":"token","content":"ok"}\n\n',
  );
  assert.deepEqual(out, [{ type: "token", content: "ok" }]);
});

test("notice and done carry the new fields", () => {
  const notice = normalizeFrame({
    type: "notice",
    kind: "model_switch",
    message: "busy",
    attempt: 2,
    of: 5,
    model_label: "Mistral Small 3.1",
  });
  assert.deepEqual(notice, {
    type: "notice",
    kind: "model_switch",
    message: "busy",
    attempt: 2,
    of: 5,
    model_label: "Mistral Small 3.1",
  });
  const done = normalizeFrame({ type: "done", usage: { tokens_in: 1 }, model_label: "Llama 3.3 70B" });
  assert.equal(done?.type, "done");
  assert.equal(done && done.type === "done" ? done.model_label : null, "Llama 3.3 70B");
});

test("missing optional fields do not throw", () => {
  assert.deepEqual(normalizeFrame({ type: "done" }), {
    type: "done",
    usage: undefined,
    model: undefined,
    model_label: undefined,
  });
  assert.equal(normalizeFrame(null), null);
  assert.equal(normalizeFrame("x"), null);
});

test("flush parses a last frame without a blank line", () => {
  const p = createFrameParser();
  assert.deepEqual(p.push('data: {"type":"error","message":"boom"}'), []);
  assert.deepEqual(p.flush(), [{ type: "error", message: "boom" }]);
});

test("friendlyError maps busy and offline cases", () => {
  assert.match(friendlyError(429), /busy right now/);
  assert.match(friendlyError(503), /busy right now/);
  assert.match(friendlyError(null), /could not reach/);
});
