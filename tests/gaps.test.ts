// Tests for capacity gaps (src/lib/gaps.ts) on an IEA GCMO 2026 fixture. Run: node --test tests/gaps.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeGaps, bottlenecks, gapStatements, PAIRS } from "../src/lib/gaps.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/iea_gaps.json", import.meta.url), "utf8"));

test("every pair has four years and balances match supply / demand", () => {
  const rows = computeGaps(f.supply, f.demand, "Stated Policies scenario");
  assert.equal(rows.length, PAIRS.length);
  for (const r of rows) {
    assert.equal(r.cells.length, 4, r.key);
    for (const c of r.cells) assert.ok(Math.abs(c.balancePct - (100 * c.supply / c.demand - 100)) < 0.2, `${r.key} ${c.year}`);
  }
});

test("2025 is the same in every scenario (base year demand)", () => {
  const a = computeGaps(f.supply, f.demand, "Stated Policies scenario");
  const b = computeGaps(f.supply, f.demand, "High Demand Scenario");
  for (let i = 0; i < a.length; i++) assert.deepEqual(a[i].cells[0], b[i].cells[0]);
});

test("High Demand is never better than STEPS", () => {
  const a = computeGaps(f.supply, f.demand, "Stated Policies scenario");
  const b = computeGaps(f.supply, f.demand, "High Demand Scenario");
  for (let i = 0; i < a.length; i++) assert.ok(b[i].worstBalancePct <= a[i].worstBalancePct + 0.01, a[i].key);
});

test("known IEA picture: copper mining short by 2035, rare-earth refining led by China", () => {
  const rows = computeGaps(f.supply, f.demand, "Stated Policies scenario");
  const cu = rows.find((r) => r.key === "copper-mining")!;
  assert.ok(cu.cells.find((c) => c.year === 2035)!.balancePct < -20);
  const ree = rows.find((r) => r.key === "ree-refining")!;
  assert.match(ree.leader.country, /China/);
  assert.ok(ree.leader.sharePct > 80);
  assert.ok(bottlenecks(rows).length > 0);
  const st = gapStatements(rows, "Stated Policies scenario");
  assert.match(st[st.length - 1], /not a forecast/);
});
