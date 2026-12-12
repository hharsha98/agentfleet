import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { extractYoutubeVideos, thumbnailUrl, youtubeId } from "./youtube";

test("youtubeId reads watch, youtu.be and ignores other links", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?v=A4p8AOu2rMM"), "A4p8AOu2rMM");
  assert.equal(youtubeId("https://youtu.be/A4p8AOu2rMM?t=3"), "A4p8AOu2rMM");
  assert.equal(youtubeId("https://example.com/watch?v=A4p8AOu2rMM"), null);
  assert.equal(youtubeId("https://www.youtube.com/"), null);
});

test("the real recorded youtube answer becomes three video cards", () => {
  const file = path.join(process.cwd(), "public/recorded/studio/youtube-research.json");
  const rec = JSON.parse(readFileSync(file, "utf8")) as {
    events: { event: { type: string; content?: string; preview?: string } }[];
  };
  const answer = rec.events.find((e) => e.event.type === "token")?.event.content ?? "";
  const previews = rec.events
    .filter((e) => e.event.type === "tool_result")
    .map((e) => e.event.preview ?? "");
  const videos = extractYoutubeVideos(answer, previews);
  assert.equal(videos.length, 3);

  const [a, b, c] = videos;
  assert.equal(a.id, "A4p8AOu2rMM");
  assert.equal(a.title, "LangGraph Explained in 4 minutes (LangGraph Tutorial)");
  assert.equal(a.channel, "CodeHead");
  assert.equal(a.length, "4:30");
  assert.equal(a.views, "128,624 views");
  assert.equal(a.thumb, thumbnailUrl("A4p8AOu2rMM"));

  assert.equal(b.channel, "NeuralNine");
  assert.equal(b.length, "53:13");
  assert.equal(b.views, "59,117 views");

  assert.equal(c.channel, "freeCodeCamp.org");
  assert.equal(c.length, "3:09:52");
  assert.equal(c.views, "1,219,930 views");
});

test("markdown link text is used as the title", () => {
  const answer =
    "1. [Intro to RAG](https://youtu.be/abcdefghijk) by Some Channel (12:05, 3.4K views)\n2. nothing here";
  const [v] = extractYoutubeVideos(answer);
  assert.equal(v.title, "Intro to RAG");
  assert.equal(v.channel, "Some Channel");
  assert.equal(v.length, "12:05");
  assert.equal(v.views, "3.4K views");
});

test("missing details stay empty instead of being invented", () => {
  const [v] = extractYoutubeVideos("Watch this: https://www.youtube.com/watch?v=zzzzzzzzzzz");
  assert.equal(v.channel, undefined);
  assert.equal(v.length, undefined);
  assert.equal(v.views, undefined);
  assert.ok(v.title.length > 0);
});

test("channel, length and views fall back to the search result", () => {
  const preview =
    "Found 1 YouTube video.\n1. Deep Dive on Agents — Agent Lab · 21:10 · 5,000 views · 2mo ago\n   https://www.youtube.com/watch?v=qqqqqqqqqqq\n   description";
  const [v] = extractYoutubeVideos("See https://youtu.be/qqqqqqqqqqq for more.", [preview]);
  assert.equal(v.title, "Deep Dive on Agents");
  assert.equal(v.channel, "Agent Lab");
  assert.equal(v.length, "21:10");
  assert.equal(v.views, "5,000 views");
});

test("duplicate links make one card, and answers without videos make none", () => {
  const a = "https://youtu.be/aaaaaaaaaaa and again https://www.youtube.com/watch?v=aaaaaaaaaaa";
  assert.equal(extractYoutubeVideos(a).length, 1);
  assert.deepEqual(extractYoutubeVideos("No links here, only https://example.com/x"), []);
  assert.deepEqual(extractYoutubeVideos(""), []);
});
