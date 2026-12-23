import assert from "node:assert/strict";
import { test } from "node:test";

import { micMessage } from "./mic-message";

test("each microphone problem gets its own plain sentence", () => {
  assert.match(micMessage("not-allowed") ?? "", /blocked the microphone/);
  assert.match(micMessage("service-not-allowed") ?? "", /blocked the microphone/);
  assert.equal(micMessage("no-speech"), "We did not hear anything. Try again.");
  assert.equal(micMessage("network"), "Dictation did not work. You can type instead.");
  assert.equal(micMessage("aborted"), null);
});
