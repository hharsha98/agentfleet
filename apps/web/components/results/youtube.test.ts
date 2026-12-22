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

// Word for word from a free model: a table whose links all say "Watch", with a "|" inside a bold title.
const TABLE = `**Ranked list**

| # | Title | Channel | Length | Views* | What it teaches (one sentence) | Link |
|---|-------|---------|--------|--------|--------------------------------|------|
| **1** | **LangGraph Complete Course for Beginners** | freeCodeCamp.org | 3 h 09 m | 1.2 M | Starts at zero and walks you through building multi-step agents. | [Watch](https://www.youtube.com/watch?v=jGg_1h0qzaM) |
| **2** | **Agentic AI Tutorial for Beginners | Langgraph Tutorial** | codebasics | 1 h 18 m | 397 K | Shows how to build basic agents from scratch, with practical examples. | [Watch](https://www.youtube.com/watch?v=CnXdddeZ4tQ) |
| **3** | **LangGraph Explained for Beginners** | KodeKloud | 13 m | 276 K | Explains how LangGraph works. | [Watch](https://www.youtube.com/watch?v=cUfLrn3TM3M) |

Watch them in this order.`;

test("a table row gives its own title, channel, length and views", () => {
  const videos = extractYoutubeVideos(TABLE);
  assert.deepEqual(
    videos.map((v) => [v.title, v.channel, v.length, v.views]),
    [
      ["LangGraph Complete Course for Beginners", "freeCodeCamp.org", "3 h 9 min", "1.2 M views"],
      ["Agentic AI Tutorial for Beginners | Langgraph Tutorial", "codebasics", "1 h 18 min", "397 K views"],
      ["LangGraph Explained for Beginners", "KodeKloud", "13 min", "276 K views"],
    ],
  );
});

test("a table with broken columns still never mixes up its rows", () => {
  const broken = "| Video | Link |\n|---|---|\n| **Intro to RAG** | 12:05 | [Watch](https://youtu.be/abcdefghijk) |\n| **Deep dive** | 40:00 | [Watch](https://youtu.be/lmnopqrstuv) |";
  assert.deepEqual(extractYoutubeVideos(broken).map((v) => [v.title, v.length]), [["Intro to RAG", "12:05"], ["Deep dive", "40:00"]]);
});

test("what YouTube itself said wins over how the answer put it", () => {
  const known = [{ kind: "videos" as const, items: [{ url: "https://www.youtube.com/watch?v=abcdefghijk", title: "RAG in 10 Minutes", channel: "Agent Lab", length: "10:21", views: "5,000 views" }] }];
  const [v] = extractYoutubeVideos("1. [RAG quick intro](https://youtu.be/abcdefghijk) by agents (10 min)", [], known);
  assert.deepEqual([v.title, v.channel, v.length, v.views], ["RAG in 10 Minutes", "Agent Lab", "10:21", "5,000 views"]);
});

test("\"from scratch\" and \"by building\" are not channels", () => {
  const [a] = extractYoutubeVideos("1. **LangGraph** https://youtu.be/aaaaaaaaaaa teaches agents from scratch, step by step.");
  assert.equal(a.channel, undefined);
  const [b] = extractYoutubeVideos("1. **LangGraph** https://youtu.be/bbbbbbbbbbb teaches agents by building a small bot, then a big one.");
  assert.equal(b.channel, undefined);
  const [c] = extractYoutubeVideos("1. **LangGraph** by codebasics, https://youtu.be/ccccccccccc");
  assert.equal(c.channel, "codebasics");
});
