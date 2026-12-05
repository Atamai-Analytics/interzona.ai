// Country exposure index: how exposed each importing country (and the EU-27 as a bloc) is to export restrictions and supplier concentration
// in its critical-mineral imports. Scores are computed in gold_schema/build_country_exposure.py into markets.country_exposure (importer x
// mineral stage) and markets.country_exposure_summary (per importer); this file is pure code (no database) that ranks, picks and words them,
// shared by the page (/tools/exposure), the chat tool (country_exposure) and node tests.
//
// Stage score = round(100 x (0.6 x (ban/quota share + 0.5 x other-restriction share) + 0.4 x supplier HHI)), shares of the importer's
// 2022-24 imports (CEPII BACI) by value. Restrictions in force: OECD inventory 2024. "2025" adds a short curated list of widely reported 2025
// measures (China's rare-earth, magnet, tungsten, bismuth, tellurium and antimony licensing, the DR Congo cobalt ban/quotas).

export type ExpRow = {
  importer: string; importer_name: string; mineral: string; mineral_label: string; stage_id: number; stage: string;
  imports_usd_m: number; controlled_share_pct: number; ban_quota_share_pct: number; supplier_hhi: number;
  top_supplier: string; top_supplier_name: string; top_supplier_share_pct: number; controlled_suppliers: string | null; score: number;
  controlled_share_2025_pct: number; score_2025: number; measures_2025: string | null;
};
export type ExpSummary = {
  importer: string; importer_name: string; mean_score: number; minerals_50_plus: number; minerals_imported: number; imports_usd_m: number;
  most_exposed: string; mean_score_2025: number; minerals_50_plus_2025: number; most_exposed_2025: string;
};
export type Basis = "2024" | "2025";

export const MAJOR_USD_M = 1000; // importers with at least US$1bn a year of these imports count as major
export const MIN_STAGE_USD_M = 1; // stages below US$1m a year are not scored
export const HIGH = 50;
export const MINERAL_LABELS: [string, string][] = [
  ["aluminium", "Aluminium (bauxite, alumina, metal)"], ["antimony", "Antimony"], ["arsenic", "Arsenic"], ["barite", "Barite"], ["beryllium", "Beryllium"], ["bismuth", "Bismuth"],
  ["chromium", "Chromium (chromite, ferrochrome)"], ["cobalt", "Cobalt"], ["copper", "Copper"], ["fluorspar", "Fluorspar"], ["graphite", "Graphite (natural)"], ["lead", "Lead"], ["lithium", "Lithium"],
  ["magnesium", "Magnesium metal"], ["manganese", "Manganese"], ["nickel", "Nickel"], ["niobium", "Niobium"], ["palladium", "Palladium"], ["phosphate", "Phosphate rock"], ["platinum", "Platinum"],
  ["rare_earths", "Rare earths"], ["silver", "Silver"], ["tantalum", "Tantalum"], ["tellurium", "Tellurium"], ["tin", "Tin"], ["titanium", "Titanium (mineral concentrates, sponge)"],
  ["tungsten", "Tungsten"], ["vanadium", "Vanadium"], ["zinc", "Zinc"], ["zirconium", "Zirconium"],
];

export const scoreOf = (r: ExpRow, b: Basis) => (b === "2025" ? r.score_2025 : r.score);
export const meanOf = (s: ExpSummary, b: Basis) => (b === "2025" ? s.mean_score_2025 : s.mean_score);
export const highOf = (s: ExpSummary, b: Basis) => (b === "2025" ? s.minerals_50_plus_2025 : s.minerals_50_plus);
export const usd = (m: number) => (m >= 1000 ? `US$${(m / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}bn` : `US$${m.toLocaleString("en-US", { maximumFractionDigits: m < 10 ? 1 : 0 })}m`);

/** Importers ranked by mean exposure (highest first); by default only major importers. */
export function rankCountries(summary: ExpSummary[], basis: Basis = "2024", minImportsUsdM = MAJOR_USD_M): ExpSummary[] {
  return summary.filter((s) => s.imports_usd_m >= minImportsUsdM).sort((a, b) => meanOf(b, basis) - meanOf(a, basis) || b.imports_usd_m - a.imports_usd_m);
}

/** One row per mineral for an importer: the stage with the highest score (ties: larger imports). */
export function mineralScores(rows: ExpRow[], basis: Basis = "2024"): ExpRow[] {
  const best = new Map<string, ExpRow>();
  for (const r of rows) {
    if (r.imports_usd_m < MIN_STAGE_USD_M) continue;
    const b = best.get(r.mineral);
    if (!b || scoreOf(r, basis) > scoreOf(b, basis) || (scoreOf(r, basis) === scoreOf(b, basis) && r.imports_usd_m > b.imports_usd_m)) best.set(r.mineral, r);
  }
  return [...best.values()].sort((a, b) => scoreOf(b, basis) - scoreOf(a, basis) || b.imports_usd_m - a.imports_usd_m);
}

export type HeatCell = { importer: string; mineral: string; score: number; other: number; stage: string; imports_usd_m: number; top: string; topPct: number; restrictedPct: number };
export type Heat = { importers: ExpSummary[]; minerals: { key: string; label: string; mean: number; n: number }[]; cells: Map<string, HeatCell> };
export const heatKey = (importer: string, mineral: string) => `${importer}|${mineral}`;

/** Importer x mineral matrix (highest-scoring stage per cell). Rows: importers by mean score; columns: minerals by mean score across rows. */
export function heatMatrix(rows: ExpRow[], summary: ExpSummary[], basis: Basis = "2024", minImportsUsdM = MAJOR_USD_M): Heat {
  const importers = rankCountries(summary, basis, minImportsUsdM);
  const keep = new Set(importers.map((s) => s.importer));
  const other: Basis = basis === "2025" ? "2024" : "2025";
  const cells = new Map<string, HeatCell>();
  const byImp = new Map<string, ExpRow[]>();
  for (const r of rows) if (keep.has(r.importer)) byImp.set(r.importer, [...(byImp.get(r.importer) ?? []), r]);
  for (const [imp, rs] of byImp) for (const r of mineralScores(rs, basis)) {
    cells.set(heatKey(imp, r.mineral), { importer: imp, mineral: r.mineral, score: scoreOf(r, basis), other: scoreOf(r, other), stage: r.stage, imports_usd_m: r.imports_usd_m, top: r.top_supplier_name, topPct: r.top_supplier_share_pct, restrictedPct: basis === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct });
  }
  const agg = new Map<string, { label: string; sum: number; n: number }>();
  for (const r of rows) if (keep.has(r.importer) && cells.has(heatKey(r.importer, r.mineral)) && !agg.has(r.mineral)) agg.set(r.mineral, { label: r.mineral_label, sum: 0, n: 0 });
  for (const c of cells.values()) { const a = agg.get(c.mineral)!; a.sum += c.score; a.n += 1; }
  const minerals = [...agg.entries()].map(([key, a]) => ({ key, label: a.label, mean: Math.round((10 * a.sum) / a.n) / 10, n: a.n })).sort((a, b) => b.mean - a.mean);
  return { importers, minerals, cells };
}

/** Why a stage scores what it does, in words. */
export function driver(r: ExpRow, basis: Basis = "2024"): string {
  const ctl = basis === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct;
  const parts = [`${Math.round(r.top_supplier_share_pct)}% from ${r.top_supplier_name}`];
  if (ctl >= 1) parts.push(`${Math.round(ctl)}% from suppliers with export restrictions${r.ban_quota_share_pct >= 1 ? ` (${Math.round(r.ban_quota_share_pct)}% under a ban or quota)` : ""}`);
  else parts.push("no imports from restricted suppliers");
  return `${r.mineral_label} (${r.stage}, ${usd(r.imports_usd_m)}/yr): ${parts.join(", ")}`;
}

export function countryStatements(s: ExpSummary, rows: ExpRow[], basis: Basis = "2024", all?: ExpSummary[]): string[] {
  const out: string[] = [];
  const ms = mineralScores(rows, basis);
  const rankList = all ? rankCountries(all, basis) : null;
  const rank = rankList ? rankList.findIndex((x) => x.importer === s.importer) : -1;
  out.push(`${s.importer_name} imports ${usd(s.imports_usd_m)} a year of the listed critical minerals (2022-24 average). Mean exposure ${meanOf(s, basis)} out of 100 across ${s.minerals_imported} minerals${basis === "2025" ? " counting 2025 measures" : " (restrictions in force in 2024)"}; ${highOf(s, basis)} score ${HIGH} or more${rank >= 0 ? `; ${rank + 1} of ${rankList!.length} major importers (US$1bn+ a year)` : ""}.`);
  const top = ms.slice(0, 3);
  if (top.length) out.push(`Most exposed: ${top.map((r) => `${driver(r, basis)} - score ${scoreOf(r, basis)}`).join("; ")}.`);
  const moved = rows.filter((r) => r.score_2025 > r.score && r.imports_usd_m >= MIN_STAGE_USD_M).sort((a, b) => b.score_2025 - b.score - (a.score_2025 - a.score));
  if (moved.length) out.push(`2025 measures not in the OECD 2024 inventory raise: ${moved.slice(0, 4).map((r) => `${r.mineral_label.toLowerCase()} ${r.stage} ${r.score} -> ${r.score_2025} (${r.measures_2025})`).join("; ")}.`);
  const big = [...rows].sort((a, b) => b.imports_usd_m - a.imports_usd_m)[0];
  if (big && !top.some((r) => r.stage_id === big.stage_id)) out.push(`Largest import by value: ${driver(big, basis)} - score ${scoreOf(big, basis)}. A high score on a small import matters less than a middling score on a large one; the page shows both.`);
  out.push("This is a screen of trade dependence, not a forecast: it shows who supplies and who restricts exports, not whether shipments will stop.");
  return out;
}

export const METHOD = [
  "Imports: CEPII BACI, average of 2022-24, by importer and supplier, for the HS codes of each mineral stage in the supply-risk table; the EU-27 is one bloc (trade between members left out), and member states are also listed on their own (their trade with other members included). Gallium, germanium, indium and rhenium are left out: their HS codes are shared with other metals.",
  "Score for each mineral stage (0-100) = 60% restrictions + 40% concentration. Restrictions: share of imports from suppliers that restricted exports of that product in 2024 (OECD inventory), a ban or quota counting in full and licensing or other measures at half. Concentration: Herfindahl index of supplier shares.",
  "A mineral's score is its highest-scoring stage with imports of at least US$1m a year; a country's score is the mean over the minerals it imports. Only importers with US$50m a year or more are scored.",
  "The 2025 view adds measures announced after the OECD data: China's export licensing of seven medium and heavy rare earths and of magnets containing them (April 2025), of tungsten, bismuth and tellurium (February 2025) and of antimony (September 2024), and the DR Congo cobalt export ban and quotas (2025). These are taken from public announcements and are not the OECD's assessment.",
  "Limits: trade by value, not by contained metal; re-exports and transit (for example through Hong Kong, Singapore or the Netherlands) count as the supplier; minerals inside finished goods are not traced; domestic production is not counted, so a large producer that also imports can look exposed; the index says who restricts, not whether shipments were stopped.",
];
