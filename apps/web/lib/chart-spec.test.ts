import assert from "node:assert/strict";
import test from "node:test";

import { readyChart } from "./chart-spec";

const BAR = {
  $schema: "https://vega.github.io/schema/vega-lite/v5.json",
  data: { values: [{ region: "EMEA", revenue: 3 }] },
  mark: "bar",
  encoding: { x: { field: "region" }, y: { field: "revenue" } },
};

test("a simple chart loses its schema address and fills its box", () => {
  const spec = readyChart(JSON.stringify(BAR));
  assert.ok(spec);
  assert.equal("$schema" in spec, false);
  assert.equal(spec.width, "container");
  assert.equal(spec.height, 260);
  assert.deepEqual(spec.data, BAR.data);
});

test("the agent's own height and colours win over ours", () => {
  const spec = readyChart(JSON.stringify({ ...BAR, height: 120, config: { bar: { color: "red" } } }));
  assert.equal(spec?.height, 120);
  assert.deepEqual((spec?.config as { bar: unknown }).bar, { color: "red" });
});

test("charts made of several charts keep their own sizes", () => {
  const spec = readyChart(JSON.stringify({ ...BAR, encoding: { ...BAR.encoding, column: { field: "year" } } }));
  assert.equal(spec?.width, undefined);
  assert.equal(readyChart(JSON.stringify({ hconcat: [BAR, BAR] }))?.width, undefined);
});

test("half a chart or something else is not a chart", () => {
  assert.equal(readyChart('{"mark": "bar", "enc'), null);
  assert.equal(readyChart("[1, 2]"), null);
  assert.equal(readyChart("hello"), null);
});

const ref = (extra: Record<string, unknown>) => readyChart(JSON.stringify({ ...BAR, ...extra }));

test("a chart that loads data from an address is refused", () => {
  assert.equal(ref({ data: { url: "https://example.com/x.csv" } }), null);
});

test("short names under the bars stand upright, long ones lean", () => {
  const angle = (names: string[]) => {
    const spec = readyChart(JSON.stringify({ mark: "bar", data: { values: names.map((n) => ({ n, v: 1 })) }, encoding: { x: { field: "n", type: "nominal" }, y: { field: "v", type: "quantitative" } } }));
    return (spec?.config as { axisXDiscrete: { labelAngle: number } }).axisXDiscrete.labelAngle;
  };
  assert.equal(angle(["North", "South", "West"]), 0);
  assert.equal(angle(["Northern region", "Southern region", "Western region"]), -35);
  assert.equal(angle([]), 0);
});

test("options hidden inside the chart are dropped", () => {
  const spec = readyChart(JSON.stringify({ mark: "bar", usermeta: { embedOptions: { config: "https://example.com/x.json" } } }));
  assert.ok(spec);
  assert.equal("usermeta" in spec, false);
});

test("an image mark with an address is refused, also when it is nested", () => {
  assert.equal(ref({ mark: { type: "image", url: "https://example.com/a.png" } }), null);
  assert.equal(ref({ layer: [{ mark: "bar" }, { mark: { type: "image", url: "x" } }] }), null);
  assert.equal(ref({ facet: { field: "a" }, spec: { data: { url: "x" }, mark: "bar" } }), null);
  assert.equal(ref({ transform: [{ lookup: "a", from: { data: { url: "x" }, key: "k" } }] }), null);
  assert.equal(ref({ encoding: { ...BAR.encoding, href: { value: "https://example.com" } } }), null);
});

test("a normal field called url inside the inline rows is fine", () => {
  assert.ok(ref({ data: { values: [{ url: "a", n: 1 }] } }));
});

test("a huge generated range is refused", () => {
  assert.equal(ref({ data: { sequence: { start: 0, stop: 1e9, step: 1 } } }), null);
  assert.equal(ref({ data: { sequence: { start: 0, stop: 10 } } })?.data !== undefined, true);
  assert.equal(ref({ data: { sequence: { start: 0, stop: 5, step: 0 } } }), null);
  assert.equal(ref({ data: { sequence: { start: 0, stop: "x" } } }), null);
});

test("more than 5000 rows are refused, 5000 are fine", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ region: "r", revenue: i }));
  assert.equal(ref({ data: { values: rows(5001) } }), null);
  assert.ok(ref({ data: { values: rows(5000) } }));
  assert.equal(ref({ datasets: { big: rows(5001) } }), null);
});
