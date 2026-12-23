import assert from "node:assert/strict";
import test from "node:test";

import {
  barSpans,
  chartChoices,
  dateLabels,
  defaultChart,
  formatNumber,
  formatTick,
  friendlyColumn,
  headline,
  labelSpots,
  lastQuery,
  lastTable,
  niceTicks,
  sortSeries,
  timelineOrder,
  toCsv,
  toSeries,
  type TableData,
} from "./chart-data";

const REGIONS: TableData = {
  kind: "table",
  columns: ["region", "revenue"],
  rows: [
    ["EMEA", 45200],
    ["AMER", 61000],
    ["APAC", 24000],
    ["LATAM", 12800],
  ],
  row_count: 4,
  truncated: false,
};

const MONTHS: TableData = {
  kind: "table",
  columns: ["month", "revenue"],
  rows: [
    ["2025-01-01", 100],
    ["2025-02-01", 120],
    ["2025-03-01", 90],
  ],
  row_count: 3,
  truncated: false,
};

test("picks the label and the number column", () => {
  const s = toSeries(REGIONS);
  assert.deepEqual(s?.labels, ["EMEA", "AMER", "APAC", "LATAM"]);
  assert.equal(s?.valueColumn, "revenue");
  assert.equal(s?.timeline, false);
  assert.equal(toSeries({ ...REGIONS, columns: ["a", "b"], rows: [["x", "y"]] }), null);
  assert.equal(toSeries({ ...REGIONS, columns: ["a"], rows: [["x"]] }), null);
});

test("dates give a timeline with short labels", () => {
  const s = toSeries(MONTHS);
  assert.equal(s?.timeline, true);
  assert.deepEqual(s?.labels, ["Jan 2025", "Feb 2025", "Mar 2025"]);
});

test("sensible default chart and choices", () => {
  assert.equal(defaultChart(toSeries(REGIONS), 4), "bar");
  assert.equal(defaultChart(toSeries(MONTHS), 3), "line");
  assert.equal(defaultChart(null, 4), "table");
  assert.deepEqual(chartChoices(toSeries(REGIONS)), ["bar", "line", "donut", "table"]);
  assert.deepEqual(chartChoices(null), ["table"]);
  const many = { ...REGIONS, rows: Array.from({ length: 10 }, (_, i) => [`p${i}`, i + 1]) };
  assert.ok(!chartChoices(toSeries(many)).includes("donut"));
  const negative = { ...REGIONS, rows: [["a", -1], ["b", 2]] };
  assert.ok(!chartChoices(toSeries(negative)).includes("donut"));
});

test("the headline is computed from the rows", () => {
  assert.equal(headline(toSeries(REGIONS)), "AMER is the highest with 61,000. That is 43% of the total.");
  assert.equal(
    headline(toSeries(MONTHS)),
    "The highest is Feb 2025 with 120. The latest, Mar 2025, is 25% lower than the one before.",
  );
  assert.equal(headline(null), "");
});

test("the latest is the latest date, even when the rows come sorted by value", () => {
  const byValue = { ...MONTHS, rows: [["2025-02-01", 120], ["2025-01-01", 100], ["2025-03-01", 90]] };
  assert.equal(
    headline(toSeries(byValue)),
    "The highest is Feb 2025 with 120. The latest, Mar 2025, is 25% lower than the one before.",
  );
  const sorted = sortSeries(toSeries(byValue)!, "low");
  assert.deepEqual(timelineOrder(sorted).labels, ["Jan 2025", "Feb 2025", "Mar 2025"]);
});

test("days read like days, and a year change is said", () => {
  assert.deepEqual(dateLabels(["2025-03-14", "2025-03-15"]), ["14 Mar", "15 Mar"]);
  assert.deepEqual(dateLabels(["2024-12-31", "2025-01-02"]), ["31 Dec 2024", "2 Jan 2025"]);
  assert.deepEqual(dateLabels(["2025-04", "2025-05"]), ["Apr 2025", "May 2025"]);
  assert.deepEqual(dateLabels(["Mar 2025"]), ["Mar 2025"]);
  const daily = toSeries({ ...MONTHS, rows: [["2025-03-15", 2], ["2025-03-14", 1], ["2025-03-16", 3]] })!;
  assert.deepEqual(timelineOrder(daily).labels, ["14 Mar", "15 Mar", "16 Mar"]);
});

test("the axis has round numbers and covers every value", () => {
  assert.deepEqual(niceTicks([2900, 4587.5, 3890]), [0, 1000, 2000, 3000, 4000, 5000]);
  assert.deepEqual(niceTicks([61000, 12800]), [0, 20000, 40000, 60000, 80000]);
  assert.deepEqual(niceTicks([0.4, 1]), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(niceTicks([0, 0]), [0, 0.2, 0.4, 0.6, 0.8, 1]);
  const below = niceTicks([-30, 50]);
  assert.ok(below[0] <= -30 && below[below.length - 1] >= 50 && below.includes(0));
});

test("labels under a line always have the same gap, and reach both ends when they can", () => {
  assert.deepEqual(labelSpots(5, 8), [0, 1, 2, 3, 4]);
  assert.deepEqual(labelSpots(5, 4), [0, 2, 4]);
  assert.deepEqual(labelSpots(13, 6), [0, 3, 6, 9, 12]);
  assert.deepEqual(labelSpots(12, 4), [0, 4, 8]);
  assert.deepEqual(labelSpots(12, 8), [0, 2, 4, 6, 8, 10]);
  assert.deepEqual(labelSpots(27, 8), [0, 4, 8, 12, 16, 20, 24]);
  assert.deepEqual(labelSpots(30, 0), [0, 29]);
  assert.deepEqual(labelSpots(1, 5), [0]);
});

test("sorting does not touch the original", () => {
  const s = toSeries(REGIONS)!;
  assert.deepEqual(sortSeries(s, "high").labels, ["AMER", "EMEA", "APAC", "LATAM"]);
  assert.deepEqual(sortSeries(s, "low").labels, ["LATAM", "APAC", "EMEA", "AMER"]);
  assert.deepEqual(s.labels, ["EMEA", "AMER", "APAC", "LATAM"]);
});

test("csv quotes what needs it", () => {
  const csv = toCsv({ ...REGIONS, columns: ["name", "n"], rows: [['A, "B"', 1], [null, 2]] });
  assert.equal(csv, 'name,n\n"A, ""B""",1\n,2');
});

test("finds the last table and its query in the steps", () => {
  const steps = [
    { tool: "sql_query", args: { query: "SELECT 1" }, data: REGIONS },
    { tool: "web_search", data: { kind: "links", items: [] } },
  ];
  assert.equal(lastTable(steps)?.rows.length, 4);
  assert.equal(lastQuery(steps), "SELECT 1");
  assert.equal(lastTable([{ tool: "x" }]), undefined);
  assert.equal(lastTable([{ data: "junk" }]), undefined);
});

test("numbers and names read nicely", () => {
  assert.equal(formatNumber(45200), "45,200");
  assert.equal(formatNumber(3.14159), "3.14");
  assert.equal(friendlyColumn("total_revenue"), "Total revenue");
});

test("a timeline line is always in date order, whatever the sort", () => {
  const series = { labelColumn: "month", valueColumn: "n", labels: ["2025-03", "2025-01", "2025-02"], values: [3, 1, 2], timeline: true };
  const sorted = sortSeries(series, "high");
  assert.deepEqual(timelineOrder(sorted).labels, ["2025-01", "2025-02", "2025-03"]);
  assert.deepEqual(timelineOrder(sorted).values, [1, 2, 3]);
  const names = { ...series, labels: ["Mar 2025", "Jan 2025", "Feb 2025"] };
  assert.deepEqual(timelineOrder(names).values, [1, 2, 3]);
});

test("bars start at a zero line and negative ones go the other way", () => {
  const { zero, bars } = barSpans([50, -25, 0]);
  assert.equal(zero, (25 / 75) * 100);
  assert.deepEqual(bars.map((b) => b.negative), [false, true, false]);
  assert.ok(bars[0].left === zero && bars[0].width > bars[1].width);
  assert.ok(Math.abs(bars[1].left + bars[1].width - zero) < 1e-9);
  assert.equal(barSpans([4, 8]).zero, 0);
  assert.equal(barSpans([-4, -8]).zero, 100);
});

test("axis numbers keep their decimals when the numbers are small", () => {
  assert.equal(formatTick(0.5, 1), "0.5");
  assert.equal(formatTick(1, 1), "1");
  assert.equal(formatTick(0, 1), "0");
  assert.equal(formatTick(1234.56, 5000), "1,235");
  assert.equal(formatTick(-0.25, 1), "-0.25");
});
