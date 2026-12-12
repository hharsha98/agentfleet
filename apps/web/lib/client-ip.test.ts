import assert from "node:assert/strict";
import test from "node:test";

import { clientIpFrom } from "./client-ip";

const h = (init: Record<string, string>) => new Headers(init);

test("uses the address the proxy in front of us wrote", () => {
  assert.equal(clientIpFrom(h({ "x-forwarded-for": "203.0.113.7" })), "203.0.113.7");
});

test("ignores entries a visitor put in front of the proxy's own entry", () => {
  assert.equal(
    clientIpFrom(h({ "x-forwarded-for": "1.2.3.4, 5.6.7.8 , 203.0.113.7" })),
    "203.0.113.7",
  );
});

test("a forged cf-connecting-ip never wins over X-Forwarded-For", () => {
  assert.equal(
    clientIpFrom(h({ "x-forwarded-for": "203.0.113.7", "cf-connecting-ip": "9.9.9.9" })),
    "203.0.113.7",
  );
});

test("falls back to the CDN header, then to one shared bucket", () => {
  assert.equal(clientIpFrom(h({ "cf-connecting-ip": "198.51.100.2" })), "198.51.100.2");
  assert.equal(clientIpFrom(h({ "true-client-ip": "198.51.100.3" })), "198.51.100.3");
  assert.equal(clientIpFrom(h({ "x-forwarded-for": " , " })), "web-proxy");
  assert.equal(clientIpFrom(h({})), "web-proxy");
});
