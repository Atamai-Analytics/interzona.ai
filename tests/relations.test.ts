// Tests for the relations scores in the supply-risk tool. Run: node --experimental-strip-types --test tests/relations.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { band, relations, relationsStatement, signed } from "../src/lib/relations.ts";

const row = (buyer: string, partner: string, year: number, score: number) => ({ buyer, partner, year, score });
test("one buyer: this year's score, the earlier one, and no score toward itself", () => {
  const m = relations([row("USA", "CHN", 2024, -0.2546), row("USA", "CHN", 2019, -0.05), row("USA", "USA", 2024, 1), row("USA", "CHL", 2019, 0.5)]);
  assert.deepEqual(m.get("CHN"), { score: -0.25, before: -0.05, min: -0.25, max: -0.25, n: 1 });
  assert.ok(!m.has("USA")); assert.ok(!m.has("CHL"), "a pair with no 2024 value has no score");
});
test("a bloc is the plain average with its range", () => {
  const m = relations([row("DEU", "CHN", 2024, 0.4), row("LTU", "CHN", 2024, -0.4), row("HUN", "CHN", 2024, 0.6)]).get("CHN")!;
  assert.equal(m.score, 0.2); assert.equal(m.min, -0.4); assert.equal(m.max, 0.6); assert.equal(m.n, 3);
});
test("cut-offs and signs", () => {
  assert.deepEqual([-0.01, 0, 0.29, 0.3].map(band), ["strained", "mixed", "mixed", "friendly"]);
  assert.deepEqual([0.5, -0.25, 0].map(signed), ["+0.50", "−0.25", "0.00"]);
});
test("statement: bands, home output, unscored producers, change since 2019", () => {
  const rel = relations([row("USA", "COD", 2024, 0.29), row("USA", "RUS", 2024, -0.44), row("USA", "RUS", 2019, -0.2), row("USA", "AUS", 2024, 0.64)]);
  const p = [["DR Congo", "COD", 73.1], ["Russia", "RUS", 2.4], ["Australia", "AUS", 1.2], ["United States", "USA", 0.3], ["New Caledonia", "NCL", 1]].map(([country, iso3, share]) => ({ country, iso3, share }) as { country: string; iso3: string; share: number });
  const s = relationsStatement("the United States", ["USA"], "mine production", p, rel)!;
  assert.match(s, /2\.4% from producers with strained relations, below 0 \(Russia 2\.4% of supply, score −0\.44, −0\.20 in 2019\)/);
  assert.match(s, /73\.1% from producers with mixed relations/); assert.match(s, /1\.2% from producers with friendly/);
  assert.match(s, /0\.3% is produced at home/); assert.match(s, /no score for New Caledonia/);
  assert.match(s, /Close calls, within 0\.05 of a cut-off: DR Congo \+0\.29\./);
  const eu = relations([row("DEU", "COD", 2024, 0.6), row("LTU", "COD", 2024, -0.2)]);
  assert.match(relationsStatement("the EU", ["DEU", "LTU"], "mine production", p, eu)!, /DR Congo 73\.1% of supply, score \+0\.20, members from −0\.20 to \+0\.60/);
  assert.equal(relationsStatement("X", [], "s", [p[4]], rel), null);
});
