// Tests for the project lens (src/lib/projectlens.ts) on real rows saved 24 Dec 2026. Run: node --test tests/projectlens.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { breakevenP, buildProjects, chanceOf, cleanNotes, filterProjects, lensRows, lensStatements, money, ODDS_NOTE, priceText, parseMoney, parseNpv, projectEv, rateInText, readLens, spendOf, stageOf, START_P, startState, toUsd, TRACK, viewText, writeLens, type LensState } from "../src/lib/projectlens.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/projects.json", import.meta.url), "utf8"));
const { projects, excluded } = buildProjects(f.rows, f.fx);
const st = (p: Partial<LensState> = {}): LensState => ({ ...startState(), ...p });
const get = (n: string) => projects.find((p) => p.name.startsWith(n))!;
const near = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test("the brief's reference values", () => {
  near(projectEv(0.3, 500, 40), 110); near(breakevenP(500, 40)!, 0.08); assert.equal(breakevenP(-10, 40), null); assert.equal(breakevenP(0, 40), null);
});

test("starting chances match the track record, and the note says which have a source", () => {
  for (const k of ["scoping", "fs"] as const) {
    const { n, built, low, high } = TRACK[k], p = built / n, z = 1.96, d = 1 + (z * z) / n, mid = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    near(START_P[k], p, 0.005); near(low, mid - h, 0.005); near(high, mid + h, 0.005);
  }
  assert.match(ODDS_NOTE, /18%: 4 of 22, range 7% to 39%.*40%: 10 of 25, range 23% to 59%.*PFS \(25%\), Other \(18%\).*no source/);
});

test("amounts and discount rates are read from every wording in the view", () => {
  assert.deepEqual(parseNpv("fs_npv_posttax_8pct: 1859 US$M (study base case)"), { orig: 1859, cur: "USD", rate: 8 });
  assert.deepEqual(parseNpv("fs_npv_posttax_7_5pct: 10 C$M"), { orig: 10, cur: "CAD", rate: 7.5 });
  assert.deepEqual(parseNpv("fs_npv_posttax: 507 A$M at 7.5% (study base case)"), { orig: 507, cur: "AUD", rate: 7.5 });
  assert.deepEqual(parseNpv("fs_npv_posttax_5pct: 2.87 A$B (study base case)"), { orig: 2870, cur: "AUD", rate: 5 });
  assert.deepEqual(parseNpv("fs_npv_posttax_real: -204.8 US$M"), { orig: -204.8, cur: "USD", rate: null });
  assert.equal(parseNpv("fs_npv_posttax_8pct: 10 pesos"), null); assert.equal(parseMoney("about 5 US$M"), null); assert.equal(parseMoney(null), null);
  assert.equal(rateInText("NPV of R5.9 billion at a nominal post-tax discount rate of 18.47%, on"), 18.47); assert.equal(rateInText("After-tax NPV US$2,070M at 15% to"), 15); assert.equal(rateInText("Table 8 lists 'pre-tax real 8%'"), null);
});

test("conversion uses the study's month, else the last month held before it", () => {
  const fx = { AUD: [{ month: "2024-01", rate: 1.5 }, { month: "2024-02", rate: 2 }] };
  near(toUsd({ orig: 300, cur: "AUD" }, "2024-01-20", fx)!.usd, 200); near(toUsd({ orig: 300, cur: "AUD" }, "2026-12-01", fx)!.usd, 150);
  assert.equal(toUsd({ orig: 1, cur: "AUD" }, "2023-12-31", fx), null); assert.equal(toUsd({ orig: 1, cur: "SEK" }, "2024-01-20", fx), null);
  assert.equal(toUsd({ orig: 5, cur: "USD" }, null, {})!.usd, 5);
});

test("real rows: currencies, mixed currencies, study types", () => {
  assert.equal(get("Havieron").npv.orig, 2870); assert.equal(get("Havieron").npv.cur, "AUD");
  const cr = get("Crawford"); assert.equal(cr.npv.fx, null); assert.equal(cr.capex!.cur, "CAD"); assert.ok(cr.capex!.usd < cr.capex!.orig);
  for (const [n, s] of [["KSM", "pfs"], ["Zinnwald", "pfs"], ["Aguablanca", "pfs"], ["Songwe", "fs"], ["Redmoor", "scoping"], ["Nolans", "other"], ["Zero Carbon", "fs"]] as const) assert.equal(get(n).stage, s, n);
  assert.equal(stageOf("Feasibility Study Announcement (JORC)", "eDFS update"), "fs"); assert.equal(stageOf(null, null), "other");
  assert.equal(get("Tanbreez").rate, 15); assert.equal(get("Bokoni").rate, 18.47); assert.equal(get("Rovina").rate, null);
  assert.ok(get("Pozuelos").total!.usd > 2.5 * get("Pozuelos").capex!.usd);
});

test("nothing is dropped silently", () => {
  assert.equal(projects.length + excluded.length, f.rows.length);
  const why = (n: string) => excluded.find((e) => e.name.startsWith(n))?.reason;
  assert.equal(why("Talga"), "Only a pre-tax NPV"); assert.equal(why("Viscaria"), "Tax basis of the NPV not stated"); assert.equal(why("McIlvenna"), "No NPV in the study");
});

test("views, ranks and missing capex", () => {
  const npv = lensRows(projects, st({ view: "npv" })); assert.ok(npv.every((x) => x.rank === x.npvRank && x.change === 0)); assert.ok(npv[0].row.name.startsWith("Reko Diq"));
  const ev = lensRows(projects, st()), zero = ev.find((x) => x.row.name.startsWith("Zero Carbon"))!;
  assert.equal(zero.value, null); assert.equal(zero.rank, null); assert.equal(ev.at(-1), zero, "unranked rows come last");
  near(ev[0].value!, startState().p[ev[0].row.stage] * ev[0].row.npv.usd - 20 - 0.03 * ev[0].row.capex!.usd);
  assert.notEqual(lensRows(projects, st({ share: 0 })).find((x) => x.row === zero.row)!.value, null, "a fixed spend needs no capex");
  const be = lensRows(projects, st({ view: "breakeven" })).filter((x) => x.rank !== null); assert.ok(be.every((x, i) => !i || be[i - 1].value! <= x.value!), "lowest chance first");
  const own = st({ per: { [zero.row.id]: { p: 0.5, s: 100 } } }); assert.equal(chanceOf(own, zero.row), 0.5); assert.equal(spendOf(own, zero.row), 100);
  const byStage = st({ p: { scoping: 0.05, pfs: 0.2, fs: 0.5, other: 0.2 } }); assert.ok(lensRows(projects, byStage).find((x) => x.row.name.startsWith("Pozuelos"))!.change! < 0);
});

test("filters and statements", () => {
  assert.ok(filterProjects(projects, st({ rate: "8" })).every((p) => p.rate === 8)); assert.ok(filterProjects(projects, st({ rate: "none" })).every((p) => p.rate === null));
  assert.ok(filterProjects(projects, st({ since: "2025" })).every((p) => p.date! >= "2025"));
  const flat = { scoping: 0.3, pfs: 0.3, fs: 0.3, other: 0.3 }, s = lensStatements(projects, st({ p: flat })).join(" "); assert.match(s, /same chance of success/); assert.doesNotMatch(lensStatements(projects, st()).join(" "), /same chance of success/); assert.match(s, /run from 5% to 18\.47%/); assert.match(s, /listed last without a rank/); assert.match(s, /converted to US dollars/);
  assert.doesNotMatch(lensStatements(projects, st({ rate: "8" })).join(" "), /Discount rates here/);
  assert.match(lensStatements(projects, st({ view: "breakeven", share: 0 })).join(" "), /same early spending/); assert.doesNotMatch(lensStatements(projects, st({ view: "breakeven" })).join(" "), /same early spending/);
  assert.deepEqual(lensStatements(projects, st({ mineral: "Unobtainium" })), ["No project matches these filters."]);
});

test("notes lose the chat instructions, wording is plain", () => {
  assert.deepEqual(cleanNotes("CAUTION: Magnis was DELISTED in January 2026 - say so. | SUPERSEDED: The 2022 PEA (doc 963) is superseded but loaded."), ["Caution: Magnis was DELISTED in January 2026.", "Superseded: The 2022 PEA is superseded but loaded."]);
  assert.equal(priceText("24000 US$/t Li2CO3; 4.03 US$/lb Cu; 23865 EUR/t LHM"), "US$24,000/t Li2CO3; US$4.03/lb Cu; EUR 23,865/t LHM"); assert.equal(priceText(null), null);
  assert.equal(money(13014), "US$13.0bn"); assert.equal(money(-42.3), "-US$42.3m"); assert.equal(viewText(0.0123, "breakeven"), "1.2%"); assert.equal(viewText(1.2, "breakeven"), "over 100%"); assert.equal(viewText(null, "ev"), "–");
});

test("page address round trip; bad values are ignored", () => {
  const p = new URLSearchParams(), s = st({ view: "breakeven", fixed: 40, share: 0, mineral: "Copper", rate: "7.5", stage: "fs", since: "2023", per: { 34: { p: 0.6, s: null }, 35: { p: null, s: 12.5 } }, p: { scoping: 0.1, pfs: 0.2, fs: 0.4, other: 0.2 } });
  writeLens(p, s); assert.deepEqual(readLens(new URLSearchParams(p.toString())), s);
  const q = new URLSearchParams(); writeLens(q, st()); assert.equal(q.toString(), "", "defaults leave the address clean");
  assert.deepEqual(readLens(new URLSearchParams("v=x&p=2:0:0:0&s=-1:5&o=abc:1:1,7:9:,8::&r=abc&t=zz&y=1")), startState());
});
