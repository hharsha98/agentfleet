import assert from "node:assert/strict";
import test from "node:test";

import { plainError } from "./plain-error";

// The left side is what apps/api/app/llm_resilience.py really sends.
const CASES: [string, string][] = [
  ["All 3 free AI models are busy or out of quota right now (rate limit). Please try again in a minute.", "The free AI models are all busy right now. Please try again in a minute."],
  ["All 1 free AI model is busy or out of quota right now (rate limit). Please try again in a minute.", "The free AI models are all busy right now. Please try again in a minute."],
  ["The free AI model is rate limited right now (RateLimitError, HTTP 429). Please try again in a minute.", "The free AI model is busy right now. Please try again in a minute."],
  ["The AI model took too long to answer (APITimeoutError, timeout). Please try again.", "The AI model took too long to answer. Please try again."],
  ["Could not reach the AI model service (APIConnectionError, connection error). Please try again.", "Could not reach the AI model service. Please try again."],
  ["The AI model service is having problems (InternalServerError, HTTP 503). Please try again.", "The AI model service is having problems. Please try again."],
  ["Llama 3.3 70B is having problems (500), so I switched to Mistral Small 3.1 (try 2 of 3).", "Llama 3.3 70B is having problems, so I switched to Mistral Small 3.1 (try 2 of 3)."],
  ["Llama 3.3 70B is rate-limited (429), so I switched to Mistral Small 3.1 (try 2 of 3).", "Llama 3.3 70B is busy right now, so I switched to Mistral Small 3.1 (try 2 of 3)."],
  ["The AI model run stopped unexpectedly (ValueError). Please try again.", "The AI model run stopped unexpectedly. Please try again."],
];

test("the technical note goes, the sentence stays", () => {
  for (const [server, shown] of CASES) assert.equal(plainError(server), shown);
});

test("ordinary brackets are left alone", () => {
  for (const text of ["This file is too big (12 MB). The limit is 5 MB.", "Pick two models (A and B) first.", "f() needs a value", ""]) {
    assert.equal(plainError(text), text);
  }
});
