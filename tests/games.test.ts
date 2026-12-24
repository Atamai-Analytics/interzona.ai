// Tests for the strategy games (src/lib/games.ts) against the Decision Lab brief's Python (values saved in fixtures/games.json).
// Run: node --test tests/games.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { governmentGame, historyStatements, num, pct, population, populationStatements, readInputs, replicator, setStyle, START, twoPlayer, twoPlayerStatements, twoPopulation, writeInputs, type Inputs } from "../src/lib/games.ts";

const ref = JSON.parse(readFileSync(new URL("./fixtures/games.json", import.meta.url), "utf8"));
const near = (a: number, b: number, tol = 1e-6, m = "") => assert.ok(Math.abs(a - b) < tol, `${m} ${a} vs ${b}`);
const x = (p: Partial<Inputs> = {}): Inputs => ({ ...START, ...p });

test("every equilibrium matches the reference", () => {
  for (const [a, want] of ref.games) {
    const got = governmentGame(...(a as [number, number, number, number])); assert.equal(got.length, want.length, `${a}`);
    got.forEach((e, i) => { near(e.x, want[i][0]); near(e.y, want[i][1]); assert.equal(e.kind, want[i][2]); });
  }
});
test("paths match the reference", () => {
  for (const [[v, c, x0, steps], want] of ref.rep) near(replicator(v, c, x0, 0.01, steps), want, 1e-9, `${v} ${c}`);
  for (const [[v, c, x0, y0], want] of ref.two) { const got = twoPopulation(v, c, v, c, x0, y0); near(got[0], want[0]); near(got[1], want[1]); }
});
test("the two pure outcomes come first and the mixed one last", () => {
  for (const [a] of ref.games) { const g = governmentGame(...(a as [number, number, number, number])), i = g.findIndex((e) => e.kind === "mixed"); assert.ok(i < 0 || i === g.length - 1); }
  const t = twoPlayerStatements(x()); assert.match(t[0], /^Two outcomes are stable: either Country A restricts exports, Country B keeps supplying, or the reverse/);
  assert.match(t[1], /60% of the time and Country B 60%\. It is not a prediction/); assert.match(t[2], /settles where Country A restricts exports, Country B keeps supplying/);
});
test("wording for the other cases", () => {
  assert.match(twoPlayerStatements(x({ v1: 6, c1: 4, v2: 6, c2: 4 })).join(" "), /One outcome is stable: both sides choose to restrict exports.*1 against 3 for Country A, 1 against 3 for Country B.*both sides choose to restrict exports/);
  assert.match(twoPlayerStatements(x({ v1: 5, c1: 4, v2: 2, c2: 9 })).join(" "), /Only Country A has a prize.*Country B does best by yielding/);
  assert.match(twoPlayerStatements(x({ v1: 2, c1: 9, v2: 5, c2: 4 })).join(" "), /Only Country B has a prize/);
  assert.match(twoPlayerStatements(x({ v1: 4, c1: 4, v2: 4, c2: 4 })).join(" "), /3 outcomes are stable, partly because of a tie/);
  assert.match(twoPlayerStatements(x({ x0: 0.5, y0: 0.5 })).join(" "), /has not settled/, "exactly balanced starting points stay on the balancing point");
  assert.match(twoPlayerStatements(setStyle(x(), "firm")).join(" "), /Company A bids hard, Company B stands down/);
});
test("settling does not depend on the units", () => {
  for (const k of [0.01, 1, 200]) { const g = twoPlayer(x({ v1: 3 * k, c1: 5 * k, v2: 3 * k, c2: 5 * k })); near(g.end[0], 1, 0.01); near(g.end[1], 0, 0.01); near(population(x({ v: 3 * k, c: 5 * k })).path.y[0].at(-1)!, 0.6, 0.005); }
  for (const [v, c] of [[0, 0], [0, 5], [5, 0], [4, 4], [1000, 1], [1, 1000]]) { const p = population(x({ v, c })), g = twoPlayer(x({ v1: v, c1: c, v2: c, c2: v })); for (const s of [...p.path.y, ...g.path.y]) assert.ok(s.length === 121 && s.every((q) => q >= 0 && q <= 1)); assert.ok(p.path.t.every((t, i) => !i || t > p.path.t[i - 1]), `${v} ${c} time`); }
});
test("many similar players", () => {
  const t = populationStatements(x()).join(" "); assert.match(t, /settles at 60%, the prize divided by the cost of a conflict \(3 \/ 5\)/); assert.match(t, /both fight hard 36% of the time\. The average result is 0\.6 each, against 1\.5/);
  const h = 0.6; near(population(x()).mean, h * h * -1 + h * 0.4 * 3 + 0.4 * 0.4 * 1.5); assert.match(populationStatements(x({ v: 6, c: 4 })).join(" "), /everyone fights hard/); assert.equal(populationStatements(x({ v: 0, c: 0 })).length, 1);
});
test("history wording", () => {
  const h = { rows: [{ mineral: null, year: 2009, ores: 20, hard: 62, any: 589 }, { mineral: null, year: 2024, ores: 9, hard: 171, any: 785 }, { mineral: "tin", year: 2009, ores: 0, hard: 1, any: 9 }], minerals: [], countries: 60, credit: "", from: 2009, to: 2024 };
  assert.match(historyStatements(h, null)[0], /in 2024: 171 country-mineral pairs, against 62 in 2009.*9 country-mineral pairs, against 20/); assert.match(historyStatements(h, "tin")[0], /1 country,/); assert.match(historyStatements(h, "zinc")[0], /No measure/);
});
test("page address round trip; bad values are ignored; formats", () => {
  const s = { ...setStyle(x({ v1: 7, x0: 0.2, h0: 0.9 }), "firm"), a: "Rio & Co" }, q = new URLSearchParams(); writeInputs(q, s); assert.deepEqual(readInputs(new URLSearchParams(q.toString())), s);
  const e = new URLSearchParams(); writeInputs(e, x()); assert.equal(e.toString(), ""); assert.deepEqual(readInputs(new URLSearchParams("v1=-1&c1=&x0=1&v=abc&a=%20&s=zzz")), START);
  assert.equal(setStyle({ ...x(), a: "Chile" }, "firm").a, "Chile"); assert.equal(num(-0), "0"); assert.equal(num(-1), "-1"); assert.equal(pct(0.001), "under 1%");
});
