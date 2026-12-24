// Tests for the Decision Lab real examples (src/lib/labreal.ts), with rows as stored on 24 Dec 2026. Run: node --test tests/labreal.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { REAL, realProjects, realSupply, type Real } from "../src/lib/labreal.ts";
import { lensRows as supplyRows, readLens as readSupply } from "../src/lib/supplylens.ts";
import { readLens as readProject, type LensProject } from "../src/lib/projectlens.ts";
import { readInputs } from "../src/lib/explore.ts";
import type { ExpRow } from "../src/lib/exposure.ts";

const text = (r: Real) => [r.intro, ...r.steps, r.lesson, r.note ?? "", ...(r.table?.rows.flat() ?? [])].join(" ");
const q = (r: Real) => new URL(r.href!, "http://x").searchParams;
const base = { importer: "USA", importer_name: "United States", ban_quota_share_pct: 0, score: 0, score_2025: 0, supplier_hhi: 0 };
const pd = { ...base, mineral: "palladium", mineral_label: "Palladium", stage_id: 130, stage: "refined / metal", imports_usd_m: 2786.404, controlled_share_pct: 75, controlled_share_2025_pct: 75, top_supplier: "RUS", controlled_suppliers: "Russia 40% (ban/quota); South Africa 35%", measures_2025: null } as unknown as ExpRow;
const mag = { ...base, mineral: "rare_earths", mineral_label: "Rare earths", stage_id: 135, stage: "magnets", imports_usd_m: 578.447, controlled_share_pct: 0, controlled_share_2025_pct: 77.1, top_supplier: "CHN", controlled_suppliers: null, measures_2025: "China: licensing" } as unknown as ExpRow;
test("supply (hand-worked: 2,786.4 x 75% = 2,089.8; 578.4 x 77.1% = 446.0; ratio 4.69)", () => {
  const r = realSupply([pd, mag])!;
  assert.match(text(r), /US\$2\.79bn a year, 75% .*\(Russia 40%, South Africa 35%\)\. That is US\$2\.09bn\. .*US\$578m a year, 77% from China.*That is US\$446m\. .*4\.7 times.*more than US\$4\.69/);
  assert.equal(q(r).get("b"), "2025"); assert.equal(supplyRows([pd, mag], readSupply(q(r))!, "2025")[0].row.stage, "magnets");
});
test("supply example is hidden when the data no longer supports it", () => {
  assert.equal(realSupply([pd]), null); assert.equal(realSupply([pd, { ...mag, controlled_share_2025_pct: 0 }]), null); assert.equal(realSupply([{ ...pd, imports_usd_m: 100 }, mag]), null);
});
const usd = (n: number) => ({ usd: n, orig: n, cur: "USD", fx: null });
const proj = (o: object) => ({ company: null, status: "DEVELOPMENT", mineral: "Copper", rate: 8, irr: null, detail: null, notes: [], url: null, ...o }) as unknown as LensProject;
const V = proj({ id: 3669, name: "Vicuña", country: "Argentina", date: "2026-03-30", stage: "scoping", npv: usd(9510), capex: usd(7051), total: usd(18951), price: "US$4.6/lb Cu", title: "V study" });
const C = proj({ id: 3677, name: "Cascabel", country: "Ecuador", date: "2024-03-08", stage: "pfs", npv: usd(3221), capex: usd(1554), total: usd(4209), price: "US$3.85/lb Cu", title: "C study" });
test("projects (hand-worked: 1.35 and 2.07; 0.50 and 0.77; spending 231.53 and 66.62, so 2.4%, 2.1% and level at 164.91 / 6,289 = 2.6%)", () => {
  const r = realProjects([V, C])!, t = text(r);
  assert.match(t, /3\.0 times as much.*2\.07 against 1\.35.*0\.77 against 0\.50.*any chance above 2\.6%/); assert.match(t, /Break-even chance 2\.4% 2\.1%/); assert.match(t, /Scoping study, March 2026 Pre-feasibility study, March 2024/);
  const st = readProject(q(r)); assert.deepEqual([st.view, st.mineral, st.rate], ["ratio", "Copper", "8"]);
});
test("project example copes with missing data and hides itself when the ranking no longer flips", () => {
  assert.equal(realProjects([V]), null); assert.equal(realProjects([V, { ...C, rate: 5 }]), null); assert.equal(realProjects([V, { ...C, capex: usd(3000) }]), null);
  assert.doesNotMatch(text(realProjects([{ ...V, total: null }, C])!), /all phases/);
});
test("exploration odds (hand-worked: 0.99^100 = 36.6%, 0.999^100 = 90.5%)", () => {
  assert.match(text(REAL.explore!), /has a 37% chance of producing no mine.*1 in 1,000, that is 90%/);
  const x = readInputs(q(REAL.explore!)); assert.deepEqual([x.p, x.n, x.rho], [0.01, 100, 0]);
});
