import assert from "node:assert/strict";
import test from "node:test";

import type { YoutubeVideo } from "@/components/results/youtube";

import {
  DEFAULT_VIDEO_BRIEF,
  composeVideoRequest,
  lengthSeconds,
  reasonFor,
  sortVideos,
  underTenMinutes,
  viewCount,
} from "./video-logic";

const v = (id: string, length?: string, views?: string): YoutubeVideo => ({
  id,
  url: `https://www.youtube.com/watch?v=${id}`,
  title: `Video ${id}`,
  length,
  views,
  thumb: "",
});

test("lengths and views are read, or left empty", () => {
  assert.equal(lengthSeconds("4:30"), 270);
  assert.equal(lengthSeconds("1:02:03"), 3723);
  assert.equal(lengthSeconds("soon"), null);
  assert.equal(lengthSeconds(undefined), null);
  assert.equal(viewCount("128,624 views"), 128624);
  assert.equal(viewCount("1.2M views"), 1_200_000);
  assert.equal(viewCount("12K views"), 12_000);
  assert.equal(viewCount(undefined), null);
});

test("sorting puts unknown values last and keeps the original order for ties", () => {
  const list = [v("aaaaaaa", "10:00", "5K views"), v("bbbbbbb"), v("ccccccc", "2:00", "1M views"), v("ddddddd", "2:00")];
  assert.deepEqual(sortVideos(list, "relevance").map((x) => x.id[0]), ["a", "b", "c", "d"]);
  assert.deepEqual(sortVideos(list, "shortest").map((x) => x.id[0]), ["c", "d", "a", "b"]);
  assert.deepEqual(sortVideos(list, "views").map((x) => x.id[0]), ["c", "a", "b", "d"]);
  assert.equal(list[0].id, "aaaaaaa");
});

test("under ten minutes drops long and unknown videos", () => {
  const list = [v("aaaaaaa", "9:59"), v("bbbbbbb", "10:00"), v("ccccccc")];
  assert.deepEqual(underTenMinutes(list).map((x) => x.id[0]), ["a"]);
});

test("the reason is the sentence that says what the video teaches", () => {
  const answer = [
    "1. **Charging Explained** by VoltLab - 8:12 - 42,000 views",
    "   https://www.youtube.com/watch?v=abcdefg1",
    "   Explains why a battery charges fast at first and slows down near full, with simple pictures.",
    "2. **Other** by Someone https://www.youtube.com/watch?v=zzzzzzz2 - a short intro for beginners.",
  ].join("\n");
  const one = { ...v("abcdefg1"), title: "Charging Explained", channel: "VoltLab" };
  assert.match(reasonFor(answer, one) ?? "", /charges fast at first/);
  assert.equal(reasonFor("nothing here", one), undefined);
});

test("the request carries the brief", () => {
  const text = composeVideoRequest({ topic: "RAG", level: "expert", length: "long", count: 5 });
  assert.match(text, /5 best YouTube videos about RAG/);
  assert.match(text, /experienced/);
  assert.match(text, /over 30 minutes/);
  assert.match(text, /order I should watch/);
  assert.match(composeVideoRequest({ ...DEFAULT_VIDEO_BRIEF, topic: "  ", count: 99 }), /6 best/);
  assert.ok(!composeVideoRequest(DEFAULT_VIDEO_BRIEF).includes("—"));
});
