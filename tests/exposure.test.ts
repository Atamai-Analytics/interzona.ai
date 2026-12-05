// Tests for the country exposure index (src/lib/exposure.ts) on a fixture from markets.country_exposure. Run: node --test tests/exposure.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankCountries, mineralScores, countryStatements, scoreOf } from "../src/lib/exposure.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/exposure.json", import.meta.url), "utf8"));
const rowsOf = (iso: string) => f.rows.filter((r: { importer: string }) => r.importer === iso);
const sumOf = (iso: string) => f.summary.find((s: { importer: string }) => s.importer === iso);

test("stage scores follow the formula (60% restrictions, 40% HHI)", () => {
  for (const r of f.rows) {
    const hard = r.ban_quota_share_pct / 100, soft = (r.controlled_share_pct - r.ban_quota_share_pct) / 100;
    const want = 100 * (0.6 * (hard + 0.5 * soft) + 0.4 * r.supplier_hhi);
    assert.ok(Math.abs(r.score - want) <= 1.5, `${r.importer} ${r.mineral} ${r.stage}: ${r.score} vs ${want}`);
    assert.ok(r.score_2025 >= r.score, `${r.importer} ${r.mineral}`);
  }
});

test("major-importer ranking leaves out small importers and is sorted", () => {
  const ranked = rankCountries(f.summary);
  assert.ok(!ranked.some((s) => s.importer === "ARM"));
  assert.ok(ranked.some((s) => s.importer === "EU27") && ranked.some((s) => s.importer === "USA"));
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].mean_score >= ranked[i].mean_score);
});

test("country mean is the mean of mineral scores", () => {
  for (const iso of ["EU27", "USA", "JPN"]) {
    const ms = mineralScores(rowsOf(iso));
    const mean = ms.reduce((a, r) => a + r.score, 0) / ms.length;
    assert.ok(Math.abs(mean - sumOf(iso).mean_score) < 0.6, `${iso}: ${mean} vs ${sumOf(iso).mean_score}`);
    assert.equal(ms.length, sumOf(iso).minerals_imported, iso);
  }
});

test("EU magnets: mostly China, scored higher once the 2025 licensing is counted", () => {
  const mag = rowsOf("EU27").find((r: { mineral: string; stage: string }) => r.mineral === "rare_earths" && r.stage === "magnets");
  assert.ok(mag.top_supplier === "CHN" && mag.top_supplier_share_pct > 80);
  assert.ok(scoreOf(mag, "2025") > scoreOf(mag, "2024") + 15);
  const st = countryStatements(sumOf("EU27"), rowsOf("EU27"), "2025", f.summary).join(" ");
  assert.match(st, /magnets 31 -> 57/);
  assert.match(st, /European Union/);
});

test("heat matrix: one cell per importer and mineral, equal to the best stage, columns sorted by mean", async () => {
  const { heatMatrix, heatKey } = await import("../src/lib/exposure.ts");
  const h = heatMatrix(f.rows, f.summary, "2025");
  assert.ok(!h.importers.some((s) => s.importer === "ARM"));
  for (const iso of ["EU27", "USA", "JPN"]) {
    const best = mineralScores(rowsOf(iso), "2025");
    for (const r of best) assert.equal(h.cells.get(heatKey(iso, r.mineral))!.score, r.score_2025, `${iso} ${r.mineral}`);
  }
  for (let i = 1; i < h.minerals.length; i++) assert.ok(h.minerals[i - 1].mean >= h.minerals[i].mean);
  assert.equal(h.cells.get(heatKey("EU27", "rare_earths"))!.score, 57);
  assert.equal(h.cells.get(heatKey("EU27", "rare_earths"))!.other, 31);
});
