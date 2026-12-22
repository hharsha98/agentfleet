import assert from "node:assert/strict";
import { test } from "node:test";

import { modelHome, modelName, PICKED_FOR_YOU } from "./model-name";

test("a model id becomes the name people know", () => {
  assert.equal(modelName("cloudflare-ai/@cf/meta/llama-3.3-70b-instruct-fp8-fast"), "Llama 3.3 70B");
  assert.equal(modelName("cloudflare-ai/@cf/mistralai/mistral-small-3.1-24b-instruct"), "Mistral Small 3.1 24B");
  assert.equal(modelName("cloudflare-ai/@cf/meta/llama-4-scout-17b-16e-instruct"), "Llama 4 Scout 17B");
  assert.equal(modelName("openrouter/nvidia/nemotron-3.5-lightning:free"), "Nemotron 3.5 Lightning");
  assert.equal(modelName("openai/gpt-oss-120b"), "GPT OSS 120B");
  assert.equal(modelName("gpt-4o-mini"), "GPT 4o Mini");
  assert.equal(modelName("plain-model"), "Plain Model");
});

test("the provider reads like a name", () => {
  assert.equal(modelHome("cloudflare-ai/@cf/meta/llama-3.3-70b"), "Cloudflare");
  assert.equal(modelHome("groq/llama-3.3-70b"), "Groq");
  assert.equal(modelHome("gpt-4o-mini"), "");
});

test("the router alias and an empty id say that a free model is picked", () => {
  assert.equal(modelName("auto/best-chat"), PICKED_FOR_YOU);
  assert.equal(modelName(""), PICKED_FOR_YOU);
  assert.equal(modelName(undefined), PICKED_FOR_YOU);
});
