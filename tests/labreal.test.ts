// Tests for the Decision Lab real examples (src/lib/labreal.ts), with rows as stored on 24 Dec 2026. Run: node --test tests/labreal.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { REAL, realProjects, realSupply, type Real } from "../src/lib/labreal.ts";
import { lensRows as supplyRows, readLens as readSupply } from "../src/lib/supplylens.ts";
import { readLens as readProject, type LensProject } from "../src/lib/projectlens.ts";
import { choices, readInputs } from "../src/lib/explore.ts";
import { readInputs as readGames, twoPlayer } from "../src/lib/games.ts";
import type { ExpRow } from "../src/lib/exposure.ts";

const text = (r: Real) => [r.intro, ...(r.table?.rows.flat() ?? []), ...r.assume.rows.flat(), ...r.why, ...r.steps, r.lesson, r.note ?? ""].join(" ");
const q = (r: Real, i = 0) => new URL(r.links[i].href, "http://x").searchParams;
const base = { importer: "USA", importer_name: "United States", ban_quota_share_pct: 0, score: 0, score_2025: 0, supplier_hhi: 0 };
const pd = { ...base, mineral: "palladium", mineral_label: "Palladium", stage_id: 130, stage: "refined / metal", imports_usd_m: 2786.404, controlled_share_pct: 75, controlled_share_2025_pct: 75, top_supplier: "RUS", controlled_suppliers: "Russia 40% (ban/quota); South Africa 35%", measures_2025: null } as unknown as ExpRow;
const mag = { ...base, mineral: "rare_earths", mineral_label: "Rare earths", stage_id: 135, stage: "magnets", imports_usd_m: 578.447, controlled_share_pct: 0, controlled_share_2025_pct: 77.1, top_supplier: "CHN", controlled_suppliers: null, measures_2025: "China: licensing" } as unknown as ExpRow;
test("supply (hand-worked: 2,089.8 x 10% x 70% x 2 = 292.6; 446.0 x 30% x 90% x 10 = 1,204; level at 292.6 / 120.4 = 2.43)", () => {
  const r = realSupply([pd, mag])!;
  assert.match(text(r), /US\$2\.79bn US\$578m .*75% \(Russia 40%, South Africa 35%\) 77% \(China\).*US\$2\.09bn US\$446m .*= US\$293m a year\. .*= US\$1\.20bn a year\. .*4\.1 times the expected loss on 21% .*more than US\$2\.43/);
  const st = readSupply(q(r))!; assert.equal(q(r).get("b"), "2025"); assert.deepEqual(st.per, { 130: { q: 0.1, s: 0.3, m: 2 }, 135: { q: 0.3, s: 0.1, m: 10 } });
  assert.deepEqual(supplyRows([pd, mag], st, "2025").map((x) => Math.round(x.value)), [1204, 293]);
});
test("supply example is hidden when the data no longer supports it", () => {
  assert.equal(realSupply([pd]), null); assert.equal(realSupply([pd, { ...mag, controlled_share_2025_pct: 0 }]), null); assert.equal(realSupply([{ ...pd, imports_usd_m: 20000 }, mag]), null); assert.equal(realSupply([{ ...pd, imports_usd_m: 100 }, mag]), null);
});
const usd = (n: number) => ({ usd: n, orig: n, cur: "USD", fx: null });
const proj = (o: object) => ({ company: null, status: "DEVELOPMENT", mineral: "Copper", rate: 8, irr: null, detail: null, notes: [], url: null, ...o }) as unknown as LensProject;
const V = proj({ id: 3669, name: "Vicuña", country: "Argentina", date: "2026-03-30", stage: "scoping", npv: usd(9510), capex: usd(7051), total: usd(18951), price: "US$4.6/lb Cu", title: "V study" });
const C = proj({ id: 3677, name: "Cascabel", country: "Ecuador", date: "2024-03-08", stage: "pfs", npv: usd(3221), capex: usd(1554), total: usd(4209), price: "US$3.85/lb Cu", title: "C study" });
test("projects (hand-worked: 1,711.8 - 231.53 = 1,480.3; 805.25 - 66.62 = 738.6; at 7%: 665.7 - 231.5 = 434; level at (738.63 + 231.53) / 9,510 = 10.2%)", () => {
  const r = realProjects([V, C])!, t = text(r);
  assert.match(t, /1\.35 2\.07.*Chance of production 18% 25%.*4 of 22 copper-bearing projects.*from 7% to 39%.*18% × US\$9\.51bn − US\$232m = US\$1\.48bn.*25% × US\$3\.22bn − US\$66\.6m = US\$739m.*3\.0 times as large.*shrinks to 2\.0 times.*At 7%.*US\$434m and Cascabel leads\. The order changes at 10\.2%/);
  assert.match(t, /Scoping study, March 2026 Pre-feasibility study, March 2024/); assert.match(r.assumeNote!, /track record/); assert.match(r.sources.join(), /track record/);
  const st = readProject(q(r)); assert.deepEqual([st.view, st.mineral, st.rate, st.p.scoping, st.p.pfs], ["ev", "Copper", "8", 0.18, 0.25]);
});
test("project example hides itself when data is missing or the order no longer flips inside the range", () => {
  assert.equal(realProjects([V]), null); assert.equal(realProjects([V, { ...C, rate: 5 }]), null); assert.equal(realProjects([V, { ...C, npv: usd(1500) }]), null); assert.equal(realProjects([V, { ...C, npv: usd(8000) }]), null); assert.equal(realProjects([{ ...V, stage: "fs" }, C]), null);
});
test("exploration (hand-worked: 1,430 / 1.3298 = 1,075; 10.75 - 8 = 2.75; 0.008 x 1,075 - 0.206 x 8 - 2 = 4.95; halved: -2.6 and 0.65; 0.95^23 = 31%)", () => {
  const t = text(REAL.explore!); assert.match(t, /= US\$2\.8m on average.*from 1% to 3\.9%.*makes US\$5m on average.*would lose US\$2\.6m.*still make US\$0\.65m.*a 31% chance if the holes were unrelated/);
  assert.equal(choices(readInputs(q(REAL.explore!))).best, "survey"); const x = readInputs(q(REAL.explore!, 1)); assert.deepEqual([x.p, x.n, x.rho], [0.05, 23, 0.3]);
});
test("games (hand-worked: (4 - 10) / 2 = -3 against 2, or 4 for pushing alone; 0.52 x 2.2 = 1.14)", () => {
  const t = text(REAL.games!); assert.match(t, /= 1\.14, or 14% more income.*= -3\. If both ease off, each gets 2\..*it gets 4 instead of 2\. Two outcomes are stable.*One outcome is stable: DR Congo restricts, Main buyer yields\. DR Congo gets 8 and the buyer 0/);
  assert.equal(twoPlayer(readGames(q(REAL.games!))).pure.length, 2); const c = readGames(q(REAL.games!, 1)); assert.deepEqual([c.a, c.b, twoPlayer(c).pure], ["DR Congo", "Main buyer", [{ x: 1, y: 0, kind: "pure" }]]);
});
