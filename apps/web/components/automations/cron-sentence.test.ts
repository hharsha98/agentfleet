import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CUSTOM_TEXT,
  DEFAULT_SENTENCE,
  cronToSentence,
  describeCronLocal,
  describeSentence,
  dialAngle,
  formatWhen,
  hourlyAllowed,
  localClock,
  ordinal,
  nextRuns,
  offsetMs,
  sentenceToCron,
  untilText,
  zonedParts,
  type Sentence,
} from "./cron-sentence";

const BERLIN = "Europe/Berlin";
const NEW_YORK = "America/New_York";
const KOLKATA = "Asia/Kolkata";

// Tuesday 22 Dec 2026, 10:00 UTC: winter. Berlin is UTC+1, New York is UTC-5.
const WINTER = Date.UTC(2026, 11, 22, 10, 0);
// Wednesday 1 Jul 2026, 10:00 UTC: summer. Berlin is UTC+2, New York is UTC-4.
const SUMMER = Date.UTC(2026, 6, 1, 10, 0);

const at = (cadence: Sentence["cadence"], hour: number, minute: number, extra: Partial<Sentence> = {}): Sentence => ({
  ...DEFAULT_SENTENCE,
  cadence,
  hour,
  minute,
  ...extra,
});

test("the zone offset follows the season", () => {
  assert.equal(offsetMs(WINTER, BERLIN), 3_600_000);
  assert.equal(offsetMs(SUMMER, BERLIN), 7_200_000);
  assert.equal(offsetMs(WINTER, NEW_YORK), -5 * 3_600_000);
  assert.equal(offsetMs(SUMMER, NEW_YORK), -4 * 3_600_000);
  assert.equal(offsetMs(WINTER, KOLKATA), 5.5 * 3_600_000);
  assert.equal(offsetMs(WINTER, "UTC"), 0);
});

test("zonedParts reads the wall clock and the weekday", () => {
  const p = zonedParts(Date.UTC(2026, 11, 22, 23, 30), BERLIN);
  assert.deepEqual(p, { year: 2026, month: 12, day: 23, hour: 0, minute: 30, weekday: 3 });
  // An unknown zone name does not crash: it reads as UTC.
  assert.equal(zonedParts(WINTER, "Mars/Olympus").hour, 10);
});

test("daily: the local time is moved to UTC", () => {
  assert.equal(sentenceToCron(at("daily", 9, 0), BERLIN, WINTER), "0 8 * * *");
  assert.equal(sentenceToCron(at("daily", 9, 0), BERLIN, SUMMER), "0 7 * * *");
  assert.equal(sentenceToCron(at("daily", 9, 0), NEW_YORK, WINTER), "0 14 * * *");
  assert.equal(sentenceToCron(at("daily", 9, 0), "UTC", WINTER), "0 9 * * *");
  assert.equal(sentenceToCron(at("daily", 9, 45), KOLKATA, WINTER), "15 4 * * *");
});

test("weekly: a local day that falls on a different UTC day is shifted", () => {
  // 00:30 Monday in Berlin is 23:30 Sunday in UTC.
  assert.equal(sentenceToCron(at("weekly", 0, 30, { days: [1] }), BERLIN, WINTER), "30 23 * * 0");
  // 22:00 Friday in New York is 03:00 Saturday in UTC.
  assert.equal(sentenceToCron(at("weekly", 22, 0, { days: [5] }), NEW_YORK, WINTER), "0 3 * * 6");
  // Saturday at 00:15 in Berlin is Friday 23:15 in UTC.
  assert.equal(sentenceToCron(at("weekly", 0, 15, { days: [6, 1] }), BERLIN, WINTER), "15 23 * * 0,5");
  // No shift: the days stay as picked.
  assert.equal(sentenceToCron(at("weekly", 12, 0, { days: [4, 2] }), BERLIN, WINTER), "0 11 * * 2,4");
});

test("weekdays: Monday to Friday, with and without a day shift", () => {
  assert.equal(sentenceToCron(at("weekdays", 9, 0), BERLIN, WINTER), "0 8 * * 1-5");
  assert.equal(sentenceToCron(at("weekdays", 0, 30), BERLIN, WINTER), "30 23 * * 0,1,2,3,4");
  assert.equal(sentenceToCron(at("weekdays", 21, 0), NEW_YORK, WINTER), "0 2 * * 2,3,4,5,6");
});

test("monthly: the first of the month, including the last-day-of-month case", () => {
  assert.equal(sentenceToCron(at("monthly", 9, 0), BERLIN, WINTER), "0 8 1 * *");
  // The 1st at 00:30 in Berlin is still the last day of the month in UTC.
  assert.equal(sentenceToCron(at("monthly", 0, 30), BERLIN, WINTER), "30 23 L * *");
  // The 1st at 22:00 in New York is already the 2nd in UTC.
  assert.equal(sentenceToCron(at("monthly", 22, 0), NEW_YORK, WINTER), "0 3 2 * *");
  assert.equal(sentenceToCron(at("monthly", 9, 0, { dayOfMonth: 15 }), BERLIN, WINTER), "0 8 15 * *");
});

test("hourly: only the minute counts, and half-hour zones shift it", () => {
  assert.equal(sentenceToCron(at("hourly", 0, 15), BERLIN, WINTER), "15 * * * *");
  assert.equal(sentenceToCron(at("hourly", 0, 15), KOLKATA, WINTER), "45 * * * *");
  assert.equal(sentenceToCron(at("hourly", 0, 0), BERLIN, WINTER), "0 * * * *");
});

test("cron to sentence is the reverse of sentence to cron", () => {
  const cases: Array<[Sentence, string]> = [
    [at("daily", 9, 0), BERLIN],
    [at("daily", 9, 0), NEW_YORK],
    [at("weekdays", 0, 30), BERLIN],
    [at("weekdays", 21, 0), NEW_YORK],
    [at("weekly", 0, 30, { days: [1] }), BERLIN],
    [at("weekly", 22, 0, { days: [5] }), NEW_YORK],
    [at("weekly", 0, 15, { days: [1, 6] }), BERLIN],
    [at("monthly", 0, 30), BERLIN],
    [at("monthly", 22, 0), NEW_YORK],
    [at("monthly", 9, 0), BERLIN],
    [at("hourly", 0, 15), KOLKATA],
  ];
  for (const ref of [WINTER, SUMMER]) {
    for (const [sentence, zone] of cases) {
      const cron = sentenceToCron(sentence, zone, ref);
      const back = cronToSentence(cron, zone, ref);
      assert.ok(back, `${cron} in ${zone} should be understood`);
      assert.equal(back.cadence, sentence.cadence, `${cron} in ${zone}`);
      assert.equal(back.minute, sentence.minute, `${cron} in ${zone}`);
      if (sentence.cadence !== "hourly") assert.equal(back.hour, sentence.hour, `${cron} in ${zone}`);
      if (sentence.cadence === "weekly") assert.deepEqual(back.days, [...sentence.days].sort(), `${cron} in ${zone}`);
      if (sentence.cadence === "monthly") assert.equal(back.dayOfMonth, sentence.dayOfMonth, `${cron} in ${zone}`);
    }
  }
});

test("a cron from the server is read on the visitor's clock", () => {
  assert.equal(describeCronLocal("0 8 * * *", BERLIN, WINTER), "Every day at 09:00");
  assert.equal(describeCronLocal("0 8 * * *", NEW_YORK, WINTER), "Every day at 03:00");
  assert.equal(describeCronLocal("0 8 * * 1-5", BERLIN, WINTER), "Every weekday at 09:00");
  assert.equal(describeCronLocal("30 23 * * 0", BERLIN, WINTER), "Every Monday at 00:30");
  assert.equal(describeCronLocal("0 3 * * 6", NEW_YORK, WINTER), "Every Friday at 22:00");
  assert.equal(describeCronLocal("0 8 * * 1,4", BERLIN, WINTER), "Every Monday and Thursday at 09:00");
  assert.equal(describeCronLocal("0 8 * * 0,6", "UTC", WINTER), "Every Saturday and Sunday at 08:00");
  assert.equal(describeCronLocal("30 23 L * *", BERLIN, WINTER), "On the 1st of every month at 00:30");
  assert.equal(describeCronLocal("0 8 1 * *", BERLIN, WINTER), "On the 1st of every month at 09:00");
  assert.equal(describeCronLocal("0 8 15 * *", BERLIN, WINTER), "On the 15th of every month at 09:00");
  assert.equal(describeCronLocal("45 * * * *", KOLKATA, WINTER), "Every hour, 15 minutes past");
  assert.equal(describeCronLocal("0 * * * *", "UTC", WINTER), "Every hour, on the hour");
});

test("unknown cron is shown as a custom schedule", () => {
  for (const cron of [
    "*/15 * * * *",
    "0 9 1 6 *",
    "0 9,17 * * *",
    "0 9 * * 1 extra",
    "nonsense",
    "",
    "0 25 * * *",
    "0 9 1 * 1",
    "0 8-10 * * *",
  ]) {
    assert.equal(cronToSentence(cron, BERLIN, WINTER), null, cron);
    assert.equal(describeCronLocal(cron, BERLIN, WINTER), CUSTOM_TEXT, cron);
  }
});

test("seven days a week is 'every day', and weekday names sort Monday first", () => {
  assert.equal(describeCronLocal("0 8 * * 0,1,2,3,4,5,6", BERLIN, WINTER), "Every day at 09:00");
  assert.equal(
    describeSentence(at("weekly", 7, 5, { days: [0, 3, 1] })),
    "Every Monday, Wednesday and Sunday at 07:05",
  );
  assert.equal(describeSentence(at("hourly", 0, 0)), "Every hour, on the hour");
  assert.equal(describeSentence(at("monthly", 9, 0, { dayOfMonth: 22 })), "On the 22nd of every month at 09:00");
});

test("nextRuns lists real future times in order", () => {
  const runs = nextRuns("0 8 * * *", WINTER, 3);
  assert.deepEqual(runs, [Date.UTC(2026, 11, 23, 8), Date.UTC(2026, 11, 24, 8), Date.UTC(2026, 11, 25, 8)]);
  // 22 Dec is a Tuesday, so the next weekday runs are Wed, Thu, Fri.
  const weekdays = nextRuns("0 8 * * 1-5", Date.UTC(2026, 11, 25, 9), 3);
  assert.deepEqual(weekdays, [Date.UTC(2026, 11, 28, 8), Date.UTC(2026, 11, 29, 8), Date.UTC(2026, 11, 30, 8)]);
  // The last day of the month.
  assert.deepEqual(nextRuns("30 23 L * *", WINTER, 2), [Date.UTC(2026, 11, 31, 23, 30), Date.UTC(2027, 0, 31, 23, 30)]);
  // February has 28 days in 2027.
  assert.equal(nextRuns("0 8 L * *", Date.UTC(2027, 1, 1), 1)[0], Date.UTC(2027, 1, 28, 8));
  // A run exactly at the reference moment is not "next".
  assert.equal(nextRuns("0 10 * * *", WINTER, 1)[0], Date.UTC(2026, 11, 23, 10));
  assert.deepEqual(nextRuns("garbage", WINTER, 3), []);
});

test("nextRuns finds hourly and stepped runs", () => {
  const hourly = nextRuns("15 * * * *", WINTER, 2);
  assert.deepEqual(hourly, [Date.UTC(2026, 11, 22, 10, 15), Date.UTC(2026, 11, 22, 11, 15)]);
  assert.equal(nextRuns("*/10 * * * *", WINTER, 1)[0], Date.UTC(2026, 11, 22, 10, 10));
});

test("a schedule across midnight UTC lands on the right local day", () => {
  // Every Monday 00:30 Berlin is Sunday 23:30 UTC. The next run after Tue 22 Dec is Mon 28 Dec local.
  const cron = sentenceToCron(at("weekly", 0, 30, { days: [1] }), BERLIN, WINTER);
  const next = nextRuns(cron, WINTER, 1)[0];
  assert.equal(next, Date.UTC(2026, 11, 27, 23, 30));
  const local = localClock(next, BERLIN);
  assert.deepEqual(local, { hour: 0, minute: 30, weekday: 1 });
});

test("formatWhen speaks in the visitor's days", () => {
  const zone = BERLIN;
  assert.equal(formatWhen(Date.UTC(2026, 11, 22, 15, 0), WINTER, zone), "today 16:00");
  assert.equal(formatWhen(Date.UTC(2026, 11, 23, 8, 0), WINTER, zone), "tomorrow 09:00");
  assert.equal(formatWhen(Date.UTC(2026, 11, 24, 8, 0), WINTER, zone), "Thursday 09:00");
  assert.equal(formatWhen(Date.UTC(2027, 0, 7, 8, 0), WINTER, zone), "Thu 7 Jan, 09:00");
  // 23:30 UTC on the 22nd is already the 23rd in Berlin.
  assert.equal(formatWhen(Date.UTC(2026, 11, 22, 23, 30), WINTER, zone), "tomorrow 00:30");
});

test("untilText counts in plain units", () => {
  const ref = WINTER;
  assert.equal(untilText(ref + 20_000, ref), "less than a minute");
  assert.equal(untilText(ref + 60_000, ref), "1 minute");
  assert.equal(untilText(ref + 5 * 60_000, ref), "5 minutes");
  assert.equal(untilText(ref + (3 * 60 + 12) * 60_000, ref), "3 hours 12 minutes");
  assert.equal(untilText(ref + 2 * 3_600_000, ref), "2 hours");
  assert.equal(untilText(ref + (49 * 60) * 60_000, ref), "2 days 1 hour");
  assert.equal(untilText(ref + 48 * 3_600_000, ref), "2 days");
});

test("hourly is allowed unless the server asks for a longer gap", () => {
  assert.equal(hourlyAllowed(undefined), true);
  assert.equal(hourlyAllowed(null), true);
  assert.equal(hourlyAllowed(3600), true);
  assert.equal(hourlyAllowed(7200), false);
});

test("the dial puts midnight at the top and noon at the bottom", () => {
  assert.equal(dialAngle(0, 0), 0);
  assert.equal(dialAngle(6, 0), 90);
  assert.equal(dialAngle(12, 0), 180);
  assert.equal(dialAngle(18, 30), 277.5);
});

test("ordinal: 1st, 2nd, 3rd, 4th, 11th to 13th, 21st, 22nd, 23rd, 31st", () => {
  const got = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 24, 31].map(ordinal);
  assert.deepEqual(got, ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "24th", "31st"]);
});

test("the monthly words use correct ordinals", async () => {
  const { dayLabelFor } = await import("./dial-points");
  const { whenWords } = await import("./sentence-words");
  const monthly = (d: number): Sentence => ({ ...DEFAULT_SENTENCE, cadence: "monthly", dayOfMonth: d });
  assert.equal(dayLabelFor(monthly(2)), "2nd of month");
  assert.equal(dayLabelFor(monthly(21)), "21st of month");
  assert.ok(whenWords(monthly(22)).includes("22nd"));
});
