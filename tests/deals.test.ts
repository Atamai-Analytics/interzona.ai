import assert from "node:assert/strict";
import { test } from "node:test";
import { DEALS, mpPayment, serraVerdeMinimum, share, sicomines } from "../src/lib/deals.ts";

const near = (a: number, b: number, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} is not near ${b}`);

test("Sicomines: nothing at $5,200, half way at $6,600, full at $8,000, 30% more from $12,000", () => {
  assert.deepEqual(sicomines(4000), { low: 0, high: 0 }); assert.equal(sicomines(5200).high, 0);
  near(sicomines(6600).low, 162); near(sicomines(6600).high, 162); near(sicomines(7999.99).low, 324); assert.deepEqual(sicomines(8000), { low: 324, high: 324 });
  near(sicomines(12000).low, 421.2); near(sicomines(14508).high, 421.2);
});
test("Sicomines: a range, not one figure, where the sources differ", () => {
  const r = sicomines(10000); assert.equal(r.low, 324); near(r.high, 372.6);
  near(sicomines(11999.99).high, 421.2);
});
test("MP Materials: the gap below $110, and 30% of the excess only at full output", () => {
  assert.equal(mpPayment(69, false), 41); assert.equal(mpPayment(69, true), 41); assert.equal(mpPayment(110, true), 0);
  assert.equal(mpPayment(150, false), 0); near(mpPayment(150, true), -12);
});
test("Serra Verde: never less than the floor", () => { assert.equal(serraVerdeMinimum(69), 110); assert.equal(serraVerdeMinimum(150), 150); });
test("shares need both figures; a true zero stays zero", () => {
  near(share(230000, 310000)!, 74.19); assert.equal(share(0, 390000), 0); assert.equal(share(undefined, 390000), null); assert.equal(share(5, undefined), null);
});
test("the deal list is complete", () => {
  assert.equal(DEALS.length, 8); assert.equal(new Set(DEALS.map((d) => d.id)).size, 8);
  for (const d of DEALS) {
    assert.match(d.signed, /^\d{4}-\d{2}-\d{2}$/, d.id); assert.ok(d.sources.some((s) => s.url), d.id); assert.ok(d.missing.length, d.id);
    for (const s of d.sources) assert.ok(!s.url || s.url.startsWith("https://"), d.id);
    for (const a of [d.first, d.firm, d.exit, d.check, d.other]) assert.ok(a.short && a.short.length < 40 && a.detail.endsWith("."), `${d.id}: ${a.short}`);
    for (let i = 1; i < d.since.length; i++) assert.ok(d.since[i].date > d.since[i - 1].date, d.id);
    for (const s of d.since) assert.ok(s.date.slice(0, 7) >= d.signed.slice(0, 7), d.id);
    if (d.basis === "second-hand") assert.ok(d.warning, d.id);
  }
});
