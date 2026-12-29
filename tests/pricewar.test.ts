// Tests for the price-war test (src/lib/pricewar.ts) on study figures copied from the database, 29 Dec 2026. Run: node --test tests/pricewar.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { annuity, breakEven, breakEvenRange, buildProjects, confidenceNeeded, median, OWN, parseNpv, readOutput, readPrice, SHARE, SHARE_HIGH, SHARE_LOW, stateAt, summarise, usdM, valueAt, yearlyCost, type Fact, type RawProject } from "../src/lib/pricewar.ts";

const fx = { AUD: [{ month: "2024-01", rate: 1.5 }, { month: "2026-01", rate: 1.4 }] };
const raw = (id: number, project: string, commodity: string | null, npv: string, capex: string | null, facts: [Fact["t"], number, string][], status = "DEVELOPMENT", study_date = "2025-06-01"): RawProject => ({
  project_id: id, project, company: null, status, commodity, country: null, study_date, title: null, source_url: null, npv_posttax: npv, irr_posttax: null, initial_capex: capex, facts: facts.map(([t, v, u]) => ({ t, v, u })),
});
const TESTED = [
  raw(3681, "Copper World", "Cu", "fs_npv_posttax_8pct: 1241 US$M (study base case)", "2070 US$M", [["price", 5, "US$/lb Cu"], ["output", 95, "kt Cu per year"], ["life", 15, "years"], ["c1", 1.7, "US$/lb Cu"]]),
  raw(3673, "Costa Fuego", "Cu", "fs_npv_posttax_8pct: 1200 US$M (study base case)", "1270 US$M", [["price", 4.3, "US$/lb Cu"], ["output", 95, "kt Cu per year"], ["life", 20, "years"], ["c1", 1.38, "US$/lb Cu"]]),
  raw(3669, "Vicuña", "Cu", "fs_npv_posttax_8pct: 9510 US$M (study base case)", "7051 US$M", [["price", 4.6, "US$/lb Cu"], ["output", 314, "kt Cu per year"], ["life", 70, "years"], ["c1", 0.74, "US$/lb Cu"]]),
  raw(3854, "Thacker Pass", "Li", "fs_npv_posttax_8pct: 8700 US$M (study base case)", "2930 US$M", [["price", 24000, "US$/t Li2CO3"], ["output", 135, "ktpa Li2CO3"], ["life", 85, "years"]]),
  raw(3860, "McDermitt", "Li", "fs_npv_posttax_8pct: 3229 US$M (study base case)", "3021 US$M", [["price", 24000, "US$/t Li2CO3"], ["output", 47.5, "ktpa Li2CO3"], ["life", 40, "years"], ["c1", 8080, "US$/t Li2CO3"]]),
  raw(3853, "Salar de Arizaro", "Li", "fs_npv_posttax_8pct: 2829 US$M (study base case)", "1055 US$M", [["price", 30513, "US$/t Li2CO3"], ["output", 24.459, "ktpa Li2CO3"], ["life", 20, "years"], ["c1", 6529, "US$/t Li2CO3"]]),
  raw(3798, "Okanjande graphite", null, "fs_npv_posttax_8pct: 70.2 US$M (study base case)", "34.6 US$M", [["price", 1550, "US$/t concentrate"], ["output", 31.1, "ktpa concentrate"], ["life", 10, "years"], ["c1", 666.07, "US$/t concentrate"]]),
];
const one = (r: RawProject) => buildProjects([r], fx).projects[0], near = (a: number, b: number, tol: number) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);
const tested = buildProjects(TESTED, fx).projects;
const shareOf = (x: (typeof tested)[number]) => x.slope / (x.output * annuity(x.rate, x.life));

test("SHARE and its range come from the seven studies that test other prices", () => {
  assert.equal(tested.length, Object.keys(OWN).length);
  const s = tested.map(shareOf);
  near(median(s), SHARE, 0.001);
  assert.equal(s.filter((v) => v >= SHARE_LOW && v <= SHARE_HIGH).length, 6);
  near(Math.max(...s), 0.93, 0.01);
});

test("left out one at a time, six of seven break-evens land within 6 points of the study's own", () => {
  const errors = tested.map((x) => { const k = median(tested.filter((y) => y.id !== x.id).map(shareOf)), est = x.price - x.npv / (k * x.output * annuity(x.rate, x.life)); return Math.abs(est - breakEven(x)) / x.price; });
  console.log("error, % of study price:", errors.map((e) => (100 * e).toFixed(1)).join(", "));
  assert.equal(errors.filter((e) => e < 0.06).length, 6);
});

test("a study's own second price case is reproduced", () => {
  for (const x of tested) near(valueAt({ ...x, capex: null }, OWN[x.id].price), OWN[x.id].npv, 0.5);
});

test("value is unchanged at the study price, zero at break-even, and losses stop at the cost of building", () => {
  for (const x of tested) { near(valueAt(x, x.price), x.npv, 1e-6); near(valueAt(x, breakEven(x)), 0, 1e-6); assert.equal(valueAt(x, 0), -x.capex!); }
});

test("confidence needed: indifference between building and not building", () => {
  const x = tested.find((y) => y.name === "Thacker Pass")!, c = confidenceNeeded(x, 9000, 24000);
  assert.ok(c.kind === "share");
  near(c.value, 2930 / (2930 + 8700), 1e-9);
  near(c.value * valueAt(x, 24000) + (1 - c.value) * valueAt(x, 9000), 0, 1e-6);
  assert.equal(confidenceNeeded(x, 20000, 24000).kind, "none");
  assert.equal(confidenceNeeded(x, 9000, 12000).kind, "never");
  const weaker = confidenceNeeded(x, 9000, 18000);
  assert.ok(weaker.kind === "share" && weaker.value > c.value, "a weaker guarantee needs more confidence");
});

test("range brackets the estimate and sets the state", () => {
  for (const x of tested) { const [lo, hi] = breakEvenRange(x), be = breakEven(x); assert.ok(lo < be && be < hi, x.name); assert.equal(stateAt(x, hi), "above"); assert.equal(stateAt(x, be), "close"); assert.equal(stateAt(x, lo * 0.99), "under"); }
});

test("break-even is never below running cost plus the cost of building", () => {
  const x = one(raw(1, "Neves", "Li", "fs_npv_posttax_7pct: 539.2 US$M", "71.7 US$M", [["price", 1700, "US$/t SC5.5"], ["output", 146, "ktpa SC5.5"], ["life", 6.8, "years"], ["c1", 489, "US$/t SC5.5"]]));
  near(x.price, 1854.5, 0.1);
  near(breakEven(x), (489 * 6) / 5.5 + 71.7 / (x.output * annuity(7, 6.8)), 0.01);
  assert.ok(breakEvenRange(x)[0] >= breakEven(x) - 0.01);
});

test("units, currencies and study labels", () => {
  near(readPrice({ v: 10500, u: "US$/t Cu" })!.value, 4.763, 0.001);
  near(readPrice({ v: 998, u: "US$/st concentrate" })!.value, 1100, 1);
  near(readOutput({ v: 95, u: "kt Cu per year" })!.value, 209.44, 0.01);
  near(readOutput({ v: 543, u: "ktpa SC5.5" })!.value, 0.49775, 1e-6);
  assert.equal(readOutput({ v: 116, u: "kt Cu concentrate per year" }), null);
  near(usdM("748 A$M", "2025-06-01", fx)!, 748 / 1.5, 1e-9);
  assert.equal(usdM("748 A$M", "2020-01-01", fx), null);
  assert.deepEqual(parseNpv("fs_npv_posttax: 1504 US$M at 6%"), { amount: "1504 US$M", rate: 6 });
  assert.deepEqual(parseNpv("fs_npv_posttax_real: 204.8 US$M"), { amount: "204.8 US$M", rate: null });
});

test("projects that cannot be tested are listed with a reason, and by-product gold does not block a copper project", () => {
  const ok: [Fact["t"], number, string][] = [["price", 4.1, "US$/lb Cu"], ["price", 2100, "US$/oz Au"], ["output", 75, "kt Cu per year"], ["output", 165, "koz Au per year"], ["life", 29, "years"]];
  assert.equal(buildProjects([raw(2, "Gold credit", "Cu", "fs_npv_posttax_8pct: 930 US$M", "890 US$M", ok)], fx).projects.length, 1);
  const { projects, excluded } = buildProjects([
    raw(3, "Two products", "Li", "fs_npv_posttax_8pct: 900 US$M", null, [["price", 18000, "US$/t LiOH"], ["output", 30, "ktpa LiOH"], ["output", 242, "ktpa SC6"], ["life", 11, "years"]]),
    raw(4, "Mixed units", "Cu", "fs_npv_posttax_8pct: 900 US$M", null, [["price", 4, "US$/lb Cu"], ["output", 300, "kt concentrate per year"], ["life", 11, "years"]]),
    raw(5, "Too valuable graphite", null, "fs_npv_posttax_8pct: 338 US$M", "119.7 US$M", [["price", 1614, "US$/t concentrate"], ["output", 52, "ktpa concentrate"], ["life", 17, "years"], ["c1", 773, "US$/t concentrate"]]),
    raw(6, "No life", "Cu", "fs_npv_posttax_8pct: 900 US$M", null, [["price", 4, "US$/lb Cu"], ["output", 30, "kt Cu per year"]]),
    raw(7, "Mineral sands", null, "fs_npv_posttax_8pct: 900 US$M", null, []),
  ], fx);
  assert.equal(projects.length, 0);
  assert.deepEqual(excluded.map((x) => x.id), [3, 4, 5, 6]);
});

test("summary leaves working mines out and prices the guarantee", () => {
  const mine = one(raw(8, "Mine", "Li", "fs_npv_posttax_10pct: 1479.3 US$M", null, [["price", 16000, "US$/t Li2CO3"], ["output", 46.726, "ktpa Li2CO3"], ["life", 19, "years"], ["c1", 6742, "US$/t Li2CO3"]], "PRODUCER"));
  assert.ok(mine.working);
  const li = tested.filter((x) => x.product === "carbonate"), s = summarise([...li, mine], 9000, 24000);
  assert.equal(s.total, 3);
  assert.equal(s.rescued.length, 3);
  near(s.cost, li.reduce((t, x) => t + yearlyCost(x, 9000, 24000), 0), 1e-9);
  near(yearlyCost(li.find((x) => x.name === "Thacker Pass")!, 9000, 24000), 2025, 1e-6);
  assert.equal(summarise(li, 25000, 24000).rescued.length, 0);
});
