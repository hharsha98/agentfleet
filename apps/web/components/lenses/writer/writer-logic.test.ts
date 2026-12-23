import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_TONE,
  FORMATS,
  clamp01,
  composeWriterRequest,
  defaultWriterState,
  readingTime,
  paperPage,
  splitEmail,
  targetWords,
  toneWords,
  wordCount,
} from "./writer-logic";

test("tone words follow the pad", () => {
  assert.equal(toneWords({ playful: 0, detail: 0 }), "very serious, very short");
  assert.equal(toneWords({ playful: 1, detail: 1 }), "playful and light, detailed");
  assert.equal(toneWords(DEFAULT_TONE), "calm and professional, short");
  assert.equal(clamp01(5), 1);
  assert.equal(clamp01(Number.NaN), 0);
});

test("detailed pieces are longer than short ones", () => {
  assert.ok(targetWords({ playful: 0.5, detail: 1 }, 100) > targetWords({ playful: 0.5, detail: 0 }, 100));
  assert.equal(targetWords({ playful: 0, detail: 0.5 }, 100), 130);
});

test("the request names format, tone and topic; outreach asks for a subject", () => {
  const w = composeWriterRequest("creative-writer", { format: "story", tone: { playful: 1, detail: 1 }, topic: "A cat who runs a cafe" });
  assert.match(w, /a short story about this: A cat who runs a cafe/);
  assert.match(w, /playful and light, detailed/);
  assert.doesNotMatch(w, /Subject:/);
  const o = composeWriterRequest("outreach", defaultWriterState("outreach"));
  assert.match(o, /Subject:/);
  assert.match(o, /first email/);
  assert.ok(Object.keys(FORMATS).length === 2);
});

test("word count, reading time and email split", () => {
  assert.equal(wordCount("## Hello **big** world\n\n- one two"), 5);
  assert.equal(readingTime(0), "");
  assert.equal(readingTime(120), "Under a minute to read");
  assert.equal(readingTime(450), "About 2 minutes to read");
  assert.deepEqual(splitEmail("Subject: Quick hello\n\nHi Sam,\n\nNice to meet you."), { subject: "Quick hello", body: "Hi Sam,\n\nNice to meet you." });
  assert.equal(splitEmail("**Subject:** Hi there\nBody text")?.subject, "Hi there");
  assert.equal(splitEmail("Hi Sam, no subject here."), null);
  assert.equal(splitEmail("Subject: Only a subject"), null);
});

const SIGNED = "Hi Sam,\n\nI saw your news.\n\nWould a short call help?\n\nBest regards,\nAlex";

test("subject first, no notes: the whole rest is the email", () => {
  assert.deepEqual(splitEmail(`Subject: Hello\n\n${SIGNED}`), { subject: "Hello", body: SIGNED });
});

test("a heading or sentence before the subject is left out of the email", () => {
  const r = splitEmail(`## Draft email for Acme\n\n**Subject:** A quick idea\n\n${SIGNED}`);
  assert.equal(r?.subject, "A quick idea");
  assert.equal(r?.body, SIGNED);
});

test("notes after the signature are split off, links and all", () => {
  const stand = `## Draft email for Acme

**Subject:** A quick idea for Acme

${SIGNED}

## What this is based on
1. [Recent coverage](https://example.org/news)
2. [Company background](https://example.org/about)

I have not sent anything. Review, edit and send it yourself.`;
  const r = splitEmail(stand);
  assert.equal(r?.body, SIGNED);
  assert.match(r?.notes ?? "", /^1\. \[Recent coverage\]\(https:\/\/example.org\/news\)/);
  assert.match(r?.notes ?? "", /I have not sent anything/);
  assert.ok(!r?.notes?.includes("What this is based on"));
  const rule = splitEmail(`Subject: Hi\n\n${SIGNED}\n\n---\n\n**Facts I used**\n- one`);
  assert.equal(rule?.body, SIGNED);
  assert.equal(rule?.notes, "- one");
});

test("when the end of the email is unclear, nothing is lost", () => {
  const odd = "Hi Sam,\n\n## A heading inside\n\nMore text.";
  assert.equal(splitEmail(`Subject: Hi\n\n${odd}`)?.body, odd);
  assert.equal(splitEmail("Thanks for the call. No subject here."), null);
});

test("an email stopped after two words is not drawn, so the plain text stays", () => {
  assert.equal(paperPage("Subject: Hello there\n\nHi Sam"), null);
  assert.equal(paperPage("one two"), null);
});

test("a page with enough words is drawn, email split off", () => {
  const page = paperPage("Subject: Hello there\n\nHi Sam, thanks for your time today.");
  assert.ok(page);
  assert.equal(page.email?.subject, "Hello there");
  assert.ok(page.words >= 3);
});
