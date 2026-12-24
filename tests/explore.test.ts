// Tests for the exploration calculator (src/lib/explore.ts) against the Decision Lab brief's Python (values saved in fixtures/explore.json).
// Run: node --test tests/explore.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { choices, normCdf, normInv, pct, portfolio, portfolioStatements, readInputs, ruin, ruinCurve, START, surveySpan, surveyValue, targetStatements, usdm, writeInputs, type Inputs } from "../src/lib/explore.ts";

const ref = JSON.parse(readFileSync(new URL("./fixtures/explore.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tol = 1e-6, m = "") => assert.ok(Math.abs(a - b) < tol, `${m} ${a} vs ${b}`);
const x = (p: Partial<Inputs> = {}): Inputs => ({ ...START, ...p });

test("normal distribution matches the reference", () => {
  for (const [z, v] of ref.cdf) near(normCdf(z), v, 1e-12, `cdf ${z}`);
  for (const [p, v] of ref.inv) near(normInv(p), v, 1e-7, `inv ${p}`);
});
test("survey value matches the reference", () => {
  for (const [a, r] of ref.survey) { const s = surveyValue(...(a as [number, number, number, number, number])); for (const [k, v] of [["ev0", s.ev0], ["ev1", s.ev1], ["voi", s.voi], ["p_pos", s.pPos], ["post_pos", s.postPos], ["post_neg", s.postNeg]] as const) near(v, r[k], 1e-9, `${a} ${k}`); }
  const s = surveyValue(0.05, 100, 4, 0.8, 0.2); near(s.ev0, 1); near(s.ev1, 3.08); near(s.voi, 2.08);
});
test("risk that all targets fail matches the reference", () => {
  for (const [[p, n, rho], v] of ref.ruin) near(ruin(p, n, rho), v, 1e-6, `${p} ${n} ${rho}`);
  near(ruin(0.05, 10, 1e-9), 0.95 ** 10, 1e-4); assert.ok(ruin(0.05, 10, 0.3) > ruin(0.05, 10));
  const c = ruinCurve(0.05, 200, 0.3), fast = ruinCurve(0.05, 200, 0.3, 2000); assert.ok(c.every((v, i) => !i || v <= c[i - 1])); c.forEach((v, i) => near(fast[i], v, 1e-9, `n ${i}`));
  for (const rho of [0.01, 0.95]) near(ruinCurve(0.05, 1, rho, 2000)[1], 0.95, 1e-6, `one target, rho ${rho}`);
});
test("best choice, and the span of p where a survey is best agrees with a search", () => {
  assert.equal(choices(x()).best, "survey"); near(choices(x()).survey, 2.08); assert.equal(choices(x({ k: 5 })).best, "drill"); assert.equal(choices(x({ p: 0.001 })).best, "walk");
  assert.equal(choices(x({ sens: 0.5, fpr: 0.5, k: 0 })).best, "drill", "a survey that says nothing never wins");
  for (const s of [x(), x({ k: 0 }), x({ sens: 0.6, fpr: 0.1, d: 10, k: 2 }), x({ sens: 1, fpr: 0 }), x({ k: 3.5 }), x({ v: 3 }), x({ v: 0 })]) {
    const span = surveySpan(s), hit = Array.from({ length: 2001 }, (_, i) => i / 2000).filter((p) => choices({ ...s, p }).best === "survey");
    if (!hit.length) { assert.ok(!span || span.to - span.from < 1 / 1000, JSON.stringify(s)); continue; }
    near(span!.from, hit[0], 6e-4, "from"); near(span!.to, hit.at(-1)!, 6e-4, "to");
  }
});
test("a set of targets", () => {
  const f = portfolio(x()); near(f.fail, 0.69280469, 1e-6); near(f.failAlone, 0.95 ** 10); assert.equal(f.needAlone, 32); assert.ok(f.need! > 32); near(f.cost, 40); near(f.mean, 10);
  const g = portfolio(x({ passed: true })); near(g.chance, 0.04 / 0.23); near(g.screened!, 10 / 0.23); near(g.cost, 40 + 10 / 0.23); near(g.mean, 10 * choices(x()).survey / 0.23, 1e-6);
  assert.equal(portfolio(x({ p: 0 })).need, null); assert.equal(portfolio(x({ p: 1, n: 1 })).fail, 0);
});
test("wording", () => {
  const t = targetStatements(x()).join(" "); assert.match(t, /Surveying first is worth US\$2\.1m on average, US\$1\.1m more than drilling now/); assert.match(t, /up to US\$2\.1m\. You entered US\$1m/); assert.match(t, /from 5% to 17%; a negative one moves it to 1\.3%/); assert.match(t, /breaks even at a 4% chance/);
  assert.match(targetStatements(x({ p: 0.9 })).join(" "), /worth nothing here/); assert.match(targetStatements(x({ v: 3 })).join(" "), /no chance of success makes this target pay/); assert.match(targetStatements(x({ sens: 0.2, fpr: 0.6 })).join(" "), /no encouragement/);
  const f = portfolioStatements(x()).join(" "); assert.match(f, /all 10 targets fail: 69%\. If the targets were unrelated it would be 60%/); assert.match(f, /against 32 if they were unrelated/); assert.doesNotMatch(portfolioStatements(x({ rho: 0 })).join(" "), /unrelated/);
  assert.match(portfolioStatements(x({ n: 30 })).join(" "), /One discovery would not pay/); assert.match(portfolioStatements(x({ p: 0 })).join(" "), /more than 200 targets/); assert.doesNotMatch(portfolioStatements(x({ p: 0 })).join(" "), /unrelated/);
  assert.match(f, /makes US\$10m on average/); assert.match(portfolioStatements(x({ p: 0.02 })).join(" "), /loses US\$20m on average/);
  assert.equal(usdm(-0.001), "US$0m"); assert.equal(usdm(-4), "-US$4m"); assert.equal(usdm(1500), "US$1.50bn"); assert.equal(pct(0.0004), "under 0.1%"); assert.equal(pct(1), "100%"); assert.equal(pct(0), "0%");
});
test("page address round trip; bad values are ignored", () => {
  const q = new URLSearchParams(), s = x({ p: 0.02, v: 500, rho: 0, n: 25, passed: true }); writeInputs(q, s); assert.deepEqual(readInputs(new URLSearchParams(q.toString())), s);
  const e = new URLSearchParams(); writeInputs(e, x()); assert.equal(e.toString(), ""); assert.deepEqual(readInputs(new URLSearchParams("p=5&n=2.5&rho=1&v=&d=abc&risk=0")), START);
});
