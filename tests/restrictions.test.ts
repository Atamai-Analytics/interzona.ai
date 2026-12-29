// Tests for the restriction history (src/lib/restrictions.ts) on figures copied from the database, 29 Dec 2026. Run: node --test tests/restrictions.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { baseLevel, CASES, othersIndex, priceResult, supplyResult, timeOf, yearBefore, yearly, type Output, type Series } from "../src/lib/restrictions.ts";

const years = (from: number, v: number[]) => v.map((x, i) => ({ t: from + i, v: x }));
const annual = (from: number, v: number[]): Series => ({ monthly: false, points: years(from, v) });
const monthly = (from: number, v: number[]): Series => ({ monthly: true, points: v.map((x, i) => ({ t: from + i / 12, v: x })) });
const near = (a: number, b: number, tol = 0.6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test("the year before: a November or December event counts its own year", () => {
  assert.equal(yearBefore("2010-07-01"), 2009);
  assert.equal(yearBefore("2014-01-12"), 2013);
  assert.equal(yearBefore("2023-10-20"), 2022);
  assert.equal(yearBefore("2022-12-16"), 2022);
});
test("rare earths 2010: the first rise peaks in 2011 and is over in 2018", () => {
  const r = priceResult(annual(2008, [13600, 9300, 20000, 58100, 51200, 19100, 15200, 14800, 10600, 11500, 8860, 6080, 5130]), [], "2010-07-01")!;
  assert.equal(r.kind, "faded"); assert.equal(r.base, 9300); assert.equal(r.peak.t, 2011); near(r.peak.v, 525); assert.equal(r.back, 2018); assert.equal(r.half, 2013); assert.equal(r.others, null);
});
test("yearly cases: still up, fell, little change", () => {
  const ge = priceResult(annual(2021, [1187, 1294, 1392, 1991, 4100]), [], "2023-07-03")!, li = priceResult(annual(2021, [11700, 63700, 39000, 11800, 9000]), [], "2022-12-16")!, bx = priceResult(annual(2021, [31, 32, 31, 31, 32]), [], "2022-12-21")!;
  assert.equal(ge.kind, "up"); near(ge.peak.v, 217);
  assert.equal(li.kind, "fell"); near(li.last.v, -86); assert.equal(li.back, null);
  assert.equal(bx.kind, "flat"); assert.equal(bx.last.v, 0);
});
test("monthly prices: the base skips the month before the news, and a later separate rise is not counted", () => {
  // Jan 2019 on: 100 for seven months, a rumour month at 130, news in September, faded by February 2020, then an unrelated spike.
  const s = monthly(2019, [100, 100, 100, 100, 100, 100, 100, 130, 140, 135, 125, 115, 112, 105, 90, 90, 100, 200, 300]);
  assert.equal(baseLevel(s, "2019-09-02"), 100);
  const r = priceResult(s, [], "2019-09-02")!;
  assert.equal(r.kind, "faded"); near(r.peak.v, 40, 0.01); near(r.back!, 2020 + 1 / 12, 0.001); near(r.last.v, 200, 0.01);
});
test("a missing base gives no result rather than a wrong one", () => {
  assert.equal(priceResult(annual(2021, [1, 2]), [], "2014-01-12"), null);
  assert.equal(priceResult(null, [], "2014-01-12"), null);
  assert.equal(baseLevel(monthly(2019, [1, 1, 1]), "2019-09-02"), null);
});
test("other metals: monthly prices become full-year averages, equally weighted", () => {
  const a = monthly(2020, [...Array(12).fill(100), ...Array(12).fill(120), 999]), b = monthly(2020, [...Array(12).fill(10), ...Array(12).fill(20), 999]);
  assert.deepEqual(yearly(a).points, [{ t: 2020, v: 100 }, { t: 2021, v: 120 }]);
  const o = othersIndex([a, b], "2021-05-01", false);
  assert.deepEqual(o.map((p) => p.t), [2020, 2021]); near(o[1].v, 160, 0.01);
});

const nickel: Output = {
  Indonesia: years(2013, [440000, 177000, 130000, 199000, 345000, 606000, 853000, 771000, 1040000]), Philippines: years(2013, [446000, 523000, 554000, 347000, 366000, 345000, 323000, 334000, 387000]),
  World: years(2013, [2630000, 2450000, 2280000, 2090000, 2160000, 2400000, 2610000, 2510000, 2730000]), Guatemala: years(2016, [54000]), "Other countries": years(2013, [1, 900000]),
};
test("nickel 2014: the Philippines rose, but other countries together replaced none of the loss", () => {
  const s = supplyResult(nickel, "Indonesia", "2014-01-12")!;
  assert.equal(s.base, 2013); assert.equal(s.own.low.t, 2015); near(s.filled!, -0.129, 0.001); assert.equal(s.worldBack, 2021);
  assert.deepEqual(s.gainers.map((g) => [g.country, g.year]), [["Philippines", 2015]]); // no base figure for Guatemala; "Other countries" is not a country
});
test("bauxite 2014: Malaysia's boom counts from its 2012 figure, and others more than replaced the loss", () => {
  const s = supplyResult({
    Indonesia: years(2012, [29e6, 55.7e6, 2.55e6, 0.202e6, 1.4e6, 2.9e6]), Malaysia: [{ t: 2012, v: 2e5 }, ...years(2014, [3.26e6, 35e6, 1e6])], Guinea: years(2013, [18.8e6, 17.3e6, 18.1e6, 31.5e6]), World: years(2012, [258e6, 283e6, 245e6, 293e6, 275e6, 309e6]),
  }, "Indonesia", "2014-01-12")!;
  assert.deepEqual(s.gainers.map((g) => g.country), ["Malaysia", "Guinea"]); near(s.filled!, 1.18, 0.01); assert.equal(s.worldBack, 2015);
});
test("output that never dropped, starts late or is missing", () => {
  const grew = supplyResult({ Zimbabwe: years(2022, [1030, 14900, 20000, 28000]), World: years(2022, [146000, 204000, 222000, 290000]) }, "Zimbabwe", "2022-12-16")!;
  assert.equal(grew.filled, null); assert.equal(grew.late, false);
  const late = supplyResult({ China: years(2013, [95000, 80000]), World: years(2013, [110000, 90000]) }, "China", "2010-07-01")!;
  assert.equal(late.base, 2013); assert.ok(late.late); assert.equal(late.filled, null);
  assert.equal(supplyResult({ China: years(2013, [1]) }, "China", "2014-01-12"), null);
  assert.equal(supplyResult(undefined, "China", "2014-01-12"), null);
});
test("the case list is complete and in order", () => {
  assert.equal(CASES.length, 13); assert.equal(new Set(CASES.map((c) => c.id)).size, 13); assert.equal(CASES.filter((c) => c.old).length, 5);
  for (const c of CASES) {
    assert.ok(c.announced <= c.start, c.id); assert.ok(c.sources.length && c.sources.every((s) => s.url.startsWith("https://")), c.id);
    let t = timeOf(c.start); for (const x of c.changes) { assert.ok(timeOf(x.date) > t, c.id); t = timeOf(x.date); }
  }
});
