import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_QUESTION,
  MEASURES,
  SPLITS,
  composeDataRequest,
  ordersFor,
  showsFor,
  splitsFor,
  withChange,
} from "./ask-data";

test("customers have no product and revenue has no plan", () => {
  assert.ok(!splitsFor("customers").includes("product"));
  assert.ok(splitsFor("customers").includes("plan"));
  assert.ok(!splitsFor("revenue").includes("plan"));
  assert.ok(splitsFor("units").includes("product"));
});

test("changing the measure repairs an impossible split", () => {
  const q = withChange({ ...DEFAULT_QUESTION, split: "product" }, { measure: "customers" });
  assert.equal(q.measure, "customers");
  assert.ok(splitsFor("customers").includes(q.split));
});

test("choosing month picks a line in time order, and leaving it repairs the order", () => {
  const m = withChange(DEFAULT_QUESTION, { split: "month" });
  assert.equal(m.show, "line");
  assert.equal(m.order, "natural");
  const back = withChange(m, { split: "region" });
  assert.ok(showsFor("region").includes(back.show));
  assert.ok(ordersFor("region").includes(back.order));
});

test("every possible sentence composes a request that names the table and the numbers", () => {
  for (const m of MEASURES) {
    for (const s of splitsFor(m.id)) {
      const q = withChange(DEFAULT_QUESTION, { measure: m.id, split: s });
      const text = composeDataRequest(q);
      assert.match(text, m.table === "sales" ? /analytics_sales/ : /analytics_customers/);
      assert.match(text, /exact numbers/);
      assert.ok(!text.includes("undefined") && !text.includes("—"));
    }
  }
  assert.equal(SPLITS.length, 4);
});
