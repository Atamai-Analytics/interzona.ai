// Tests for the supply lens (src/lib/supplylens.ts) on the exposure fixture. Run: node --test tests/supplylens.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { expectedLoss, lensRows, lensStatements, readLens, writeLens, startState, type LensState } from "../src/lib/supplylens.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/exposure.json", import.meta.url), "utf8"));
const usa = f.rows.filter((r: { importer: string }) => r.importer === "USA");
const st = (p: Partial<LensState>): LensState => ({ ...startState(), ...p });
const get = (rows: ReturnType<typeof lensRows>, m: string, s: string) => rows.find((x) => x.row.mineral === m && x.row.stage.startsWith(s))!;
const near = (a: number, b: number, tol = 0.06) => assert.ok(Math.abs(a - b) < tol, `${a} vs ${b}`);

test("USA figures of the Decision Lab brief (2024 restrictions)", () => {
  const r = lensRows(usa, st({}), "2024");
  assert.equal(r.length, 45);
  for (const [m, dollars, rank, score, scoreRank] of [["palladium", 2089.8, 1, 46, 1], ["platinum", 1053.2, 2, 31, 9], ["aluminium", 358.5, 3, 18, 25], ["silver", 223.8, 4, 11, 39], ["rare_earths", 129.5, 10, 37, 6]] as const) {
    const x = get(r, m, "refined");
    near(x.value, dollars); assert.equal(x.rank, rank, m); assert.equal(x.row.score, score, m); assert.equal(x.scoreRank, scoreRank, m); assert.equal(x.change, scoreRank - rank, m);
  }
  const tin = get(r, "tin", "ores"); assert.equal(tin.row.score, 39); assert.equal(tin.value, 0); assert.equal(tin.rank, null);
});

test("2025 measures bring US magnet imports from nothing to third", () => {
  assert.equal(get(lensRows(usa, st({}), "2024"), "rare_earths", "magnets").rank, null);
  const x = get(lensRows(usa, st({}), "2025"), "rare_earths", "magnets");
  near(x.value, 446, 1); assert.equal(x.rank, 3); assert.equal(x.other, 0);
  assert.match(lensStatements("United States", usa, st({}), "2025").join(" "), /rare earths \(magnets\) from none to US\$446m/);
});

test("expected loss: brief's formula, same order as controlled dollars until one mineral differs", () => {
  near(expectedLoss(1000, 0.75, { q: 0.2, s: 0.5, m: 3 }), 225, 1e-9);
  const order = (s: LensState) => lensRows(usa, s, "2025").filter((x) => x.rank).map((x) => x.row.stage_id);
  const loss = st({ lens: "loss", all: { q: 0.3, s: 0.25, m: 2 } });
  assert.deepEqual(order(loss), order(st({})));
  const mag = get(lensRows(usa, loss, "2025"), "rare_earths", "magnets").row.stage_id;
  const own = { ...loss, per: { [mag]: { q: 0.3, s: 0, m: 20 } } };
  assert.equal(order(own)[0], mag);
  assert.ok(!lensStatements("United States", usa, own, "2025").some((s) => s.startsWith("The same assumptions")));
});

test("ban dollars never exceed controlled dollars; equal values share a rank", () => {
  for (const b of ["2024", "2025"] as const) for (const x of lensRows(f.rows.filter((r: { importer: string }) => r.importer === "JPN"), st({ lens: "ban" }), b)) assert.ok(x.row.ban_quota_share_pct <= (b === "2025" ? x.row.controlled_share_2025_pct : x.row.controlled_share_pct) + 0.11);
  const two = [usa[0], { ...usa[0], stage_id: -1 }];
  const r = lensRows(two, st({ lens: "score" }), "2024"); assert.ok(r.every((x) => x.rank === 1 && x.tied));
});

test("page address round trip, and bad values are ignored", () => {
  const s = st({ lens: "loss", all: { q: 0.25, s: 0.1, m: 2.5 }, per: { 135: { q: 1, s: 0, m: 10 } } });
  const p = new URLSearchParams("c=USA&b=2025"); writeLens(p, s);
  assert.deepEqual(readLens(new URLSearchParams(p.toString())), s); assert.equal(p.get("c"), "USA");
  assert.equal(readLens(new URLSearchParams("v=nonsense")), null);
  assert.deepEqual(readLens(new URLSearchParams("v=loss&a=9:0:1&o=x:1:1:1,5:-1:0:1,6::0:1")), st({ lens: "loss" }));
  writeLens(p, null); assert.equal(p.toString(), "c=USA&b=2025");
});
