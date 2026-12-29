import assert from "node:assert/strict";
import { test } from "node:test";
import { DEALS } from "../src/lib/deals.ts";
import { blankDeal, CODED, hasTerm, KEYS, LOOK_FOR, PICKS, pickLabel, problems, readDeal, readDraft, received, RULES, weakSpots, type OwnDeal } from "../src/lib/own-deal.ts";

const deal = (codes: Partial<OwnDeal["codes"]> = {}, term: Partial<OwnDeal["term"]> = {}): OwnDeal => { const d = blankDeal("x"); return { ...d, name: "Test", a: "Mine Co", b: "Buyer Co", codes: { ...d.codes, ...codes }, term: { ...d.term, ...term } }; };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("all eight deals are sorted into the pick-lists, with valid codes", () => {
  assert.deepEqual(Object.keys(CODED).sort(), DEALS.map((d) => d.id).sort());
  for (const id of Object.keys(CODED)) for (const k of KEYS) assert.ok(PICKS[k].some(([c]) => c === CODED[id][k]), `${id} ${k}`);
  for (const k of KEYS) assert.ok(LOOK_FOR[k]);
});
test("the sorted answers agree with the page: Not found means not found", () => {
  for (const d of DEALS) for (const k of KEYS) assert.equal(CODED[d.id][k] === "unknown", d[k].short === "Not found", `${d.id} ${k}`);
});
test("rules match the deals we expect", () => {
  const hits = Object.fromEntries(RULES.map((r) => [r.id, Object.keys(CODED).filter((id) => r.when(CODED[id])).map((s) => s.replace(/-\d+$/, ""))]));
  assert.deepEqual(hits, { "first-easy-exit": ["us-indonesia"], "first-and-bound": ["us-dr-congo", "us-indonesia", "us-ukraine"], "first-few-options": ["sicomines", "us-ukraine", "ngualla"], "firm-unchecked": ["sicomines", "us-indonesia"],
    conditions: ["sicomines", "ngualla"], "event-exit": ["serra-verde", "ngualla"], "nothing-binding": ["us-australia"], "no-way-out": ["us-ukraine"], "locked-in": ["us-dr-congo"] });
});
test("weak spots name the right side, whichever goes first", () => {
  assert.equal(weakSpots(deal({ first: "a", exit: "easy" }))[0].text, "Mine Co goes first, and Buyer Co can leave at short notice.");
  assert.equal(weakSpots(deal({ first: "b", exit: "easy" }))[0].text, "Buyer Co goes first, and Mine Co can leave at short notice.");
  assert.ok(weakSpots(deal({ first: "a", firm: "a", other: "b" })).every((p) => !/[{}]/.test(p.text + p.ask)));
});
test("nothing is claimed when answers are missing", () => {
  assert.deepEqual(weakSpots(deal()), []); assert.deepEqual(weakSpots(deal({ first: "neither", exit: "easy", other: "b", firm: "b", check: "yes" })), []);
  assert.deepEqual(weakSpots(deal({ first: "a", other: "a" })), []);
});
test("price: floor, buyer's share and ceiling", () => {
  const t = deal({}, { floor: 110, share: 30 }).term;
  assert.equal(received(69, t), 110); assert.equal(received(110, t), 110); near(received(150, t), 138); near(received(150, { ...t, ceiling: 120 }), 120);
  const cap = deal({}, { ceiling: 100 }).term; assert.equal(received(80, cap), 80); assert.equal(received(130, cap), 100);
  assert.equal(received(0, deal({}, { floor: 0 }).term), 0); assert.ok(hasTerm(cap)); assert.ok(!hasTerm(deal().term));
});
test("mistakes are caught", () => {
  assert.deepEqual(problems(deal()), []); assert.equal(problems(blankDeal("x")).length, 2);
  assert.equal(problems({ ...deal(), b: "mine co " }).length, 1); assert.equal(problems(deal({}, { floor: 10, ceiling: 5 })).length, 1);
  assert.equal(problems(deal({}, { share: 20 })).length, 1); assert.equal(problems(deal({}, { floor: 1, share: 120 })).length, 1);
});
test("a saved file comes back the same; a bad one is refused or cleaned", () => {
  const d = deal({ first: "a", check: "self" }, { floor: 110, share: 30 }); d.notes.first = { text: "Pays first", ref: "Clause 4" };
  assert.deepEqual(readDeal(JSON.parse(JSON.stringify(d)), "x"), d);
  for (const bad of [null, 5, "x", [], {}, { name: "n" }]) assert.equal(readDeal(bad, "x"), null);
  const odd = readDeal({ ...d, codes: { first: "zzz" }, notes: 7, name: "n".repeat(500), term: { floor: "12", ceiling: -4 }, extra: 1 }, "new")!;
  assert.equal(odd.codes.first, "unknown"); assert.equal(odd.name.length, 120); assert.equal(odd.term.floor, null); assert.equal(odd.term.ceiling, null); assert.equal(odd.id, "new"); assert.ok(!("extra" in odd));
});
test("a half-filled form comes back as it was, but does not count as a finished deal", () => {
  const d = { ...blankDeal("new1"), name: "Half", term: { ...blankDeal("x").term, floor: 10, ceiling: 5 } }, back = readDraft(JSON.parse(JSON.stringify(d)), "new1");
  assert.deepEqual(back, d); assert.equal(readDeal(d, "new1"), null); assert.equal(readDraft(null, "x"), null);
});
test("labels carry the names of the sides", () => { assert.equal(pickLabel("firm", "b", "Mine Co", "Buyer Co"), "Mostly on Buyer Co"); assert.equal(pickLabel("first", "a", "", ""), "the first side"); });
