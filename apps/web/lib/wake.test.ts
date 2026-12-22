import assert from "node:assert/strict";
import { test } from "node:test";

import { fetchWithWake } from "./wake";

const QUICK = [0, 5, 5];

/** A stand-in server: one entry per call, a number is a status, an Error is thrown. */
function server(...answers: (number | Error)[]) {
  const calls: string[] = [];
  const fetcher = async (url: string) => {
    calls.push(url);
    const answer = answers[Math.min(calls.length, answers.length) - 1];
    if (answer instanceof Error) throw answer;
    return new Response(null, { status: answer });
  };
  return { calls, fetcher };
}

test("a sleeping server is asked again until it answers", async () => {
  const s = server(new TypeError("Failed to fetch"), new TypeError("Failed to fetch"), 200);
  const res = await fetchWithWake("/x", {}, { fetcher: s.fetcher, backoff: QUICK });
  assert.equal(res.status, 200);
  assert.equal(s.calls.length, 3);
});

test("reading is repeated on 'not ready yet', and the last answer is handed on", async () => {
  const wakes = server(503, 200);
  assert.equal((await fetchWithWake("/x", {}, { fetcher: wakes.fetcher, backoff: QUICK })).status, 200);
  assert.equal(wakes.calls.length, 2);

  const stays = server(503);
  assert.equal((await fetchWithWake("/x", {}, { fetcher: stays.fetcher, backoff: QUICK })).status, 503);
  assert.equal(stays.calls.length, 3);
});

test("a POST that got an answer is never sent twice", async () => {
  const s = server(503, 200);
  const res = await fetchWithWake("/x", { method: "POST" }, { fetcher: s.fetcher, backoff: QUICK });
  assert.equal(res.status, 503);
  assert.equal(s.calls.length, 1);
});

test("stopping during the request ends it at once, without a second try", async () => {
  const stop = new AbortController();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    stop.abort();
    throw new DOMException("Stopped", "AbortError");
  };
  await assert.rejects(fetchWithWake("/x", { signal: stop.signal }, { fetcher, backoff: [0, 60_000] }), { name: "AbortError" });
  assert.equal(calls, 1);
});

test("stopping during the wait ends the wait", async () => {
  const stop = new AbortController();
  const s = server(new TypeError("Failed to fetch"));
  const started = Date.now();
  const waiting = fetchWithWake("/x", { signal: stop.signal }, { fetcher: s.fetcher, backoff: [0, 60_000] });
  setTimeout(() => stop.abort(), 10);
  await assert.rejects(waiting, { name: "AbortError" });
  assert.ok(Date.now() - started < 2000);
  assert.equal(s.calls.length, 1);
});
