import test from "node:test";
import assert from "node:assert/strict";
import { compareForecasts, outcome, toUnit, type ActualRow, type GuidanceRow } from "../src/lib/guidance.ts";
const G = (o: Partial<GuidanceRow> = {}): GuidanceRow => ({ company: "Capstone", pe: "2025-12-31", asset: "Pinto Valley", commodity: "Copper", measure: "production", low: 51, high: 58, unit: "kt", basis: "100% basis", latest: true, doc_title: "Report 2024", page: 19, ...o });
const A = (o: Partial<ActualRow> = {}): ActualRow => ({ company: "Capstone", pe: "2025-12-31", asset_name: "Pinto Valley", commodity: "copper", metric: "production", value: 42382, unit: "tonnes", ...o });

test("units of the same kind convert, others do not", () => {
  assert.equal(toUnit(42382, "tonnes", "kt"), 42.382);
  assert.equal(toUnit(15.38, "million wmt", "wmt"), 15380000);
  assert.equal(toUnit(1, "wmt", "tonnes"), null);
  assert.equal(toUnit(1, "US cents/lb", "US$/lb"), null);
});
test("a miss is found across units", () => {
  const [f] = compareForecasts([G()], [A()]);
  assert.equal(f.actual, 42.382);
  assert.match(f.result, /below the forecast range \(missed\)/);
  assert.equal(f.source, "Report 2024, page 19");
});
test("edges count as inside, and a higher cost is never called good", () => {
  assert.equal(outcome(51, 58, 51, "production"), "within the forecast range");
  assert.equal(outcome(51, 58, 58, "production"), "within the forecast range");
  assert.match(outcome(2.55, 2.85, 3.72, "unit_cost_cash"), /more expensive/);
  assert.match(outcome(1.6, 1.8, 1.32, "unit_cost_cash"), /cheaper/);
  assert.equal(outcome(5, 5, 5, "sales_volume"), "on target");
});
test("another mine, year or measure is never borrowed", () => {
  for (const o of [{ asset_name: "Cozamin" }, { pe: "2024-12-31" }, { metric: "sales_volume" }, { company: "Other" }]) assert.equal(compareForecasts([G()], [A(o)])[0].actual, null);
});
test("two different bases are not compared by guesswork", () => {
  const [f] = compareForecasts([G()], [A(), A({ value: 50000 })]);
  assert.equal(f.actual, null);
  assert.match(f.result, /more than one basis/);
});
test("the replaced range comes before the newer one and both are kept", () => {
  const r = compareForecasts([G({ latest: true, low: 290, high: 330 }), G({ latest: false, low: 380, high: 420 })], []);
  assert.deepEqual(r.map((x) => x.newest_in_our_reports), [false, true]);
});
