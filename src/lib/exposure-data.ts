import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { rankCountries, mineralScores, countryStatements, driver, scoreOf, meanOf, highOf, usd, MAJOR_USD_M, METHOD, type Basis, type ExpRow, type ExpSummary } from "@/lib/exposure";
import type { RefKind, Refs } from "@/lib/supplylens";

// Server side of the country exposure index (/tools/exposure, /api/exposure) and the country_exposure chat tool. Scores are precomputed in
// markets.country_exposure(_summary) by gold_schema/build_country_exposure.py; src/lib/exposure.ts ranks and words them.

export const EXPOSURE_CREDITS = [
  "CEPII BACI (version 202601, HS 2012), imports 2022-24, Etalab Open Licence 2.0",
  "OECD (2024), Inventory of Export Restrictions on Industrial Raw Materials",
  "Index and 2025 measures list by Interzona (method on the page)",
];

const COLS = `importer, importer_name, mineral, mineral_label, stage_id, stage, imports_usd_m::float AS imports_usd_m, controlled_share_pct::float AS controlled_share_pct,
  ban_quota_share_pct::float AS ban_quota_share_pct, supplier_hhi::float AS supplier_hhi, top_supplier, top_supplier_name, top_supplier_share_pct::float AS top_supplier_share_pct,
  controlled_suppliers, score, controlled_share_2025_pct::float AS controlled_share_2025_pct, score_2025, measures_2025`;
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

let cache: { at: number; summary: ExpSummary[] } | null = null;
export async function loadSummary(): Promise<ExpSummary[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.summary;
  const summary = (await runReadOnlyQuery(`SELECT importer, importer_name, mean_score::float AS mean_score, minerals_50_plus, minerals_imported, imports_usd_m::float AS imports_usd_m, most_exposed,
    mean_score_2025::float AS mean_score_2025, minerals_50_plus_2025, most_exposed_2025 FROM markets.country_exposure_summary`, 500)).rows as unknown as ExpSummary[];
  cache = { at: Date.now(), summary };
  return summary;
}
export async function loadImporterRows(importer: string): Promise<ExpRow[]> {
  return (await runReadOnlyQuery(`SELECT ${COLS} FROM markets.country_exposure WHERE importer = ${lit(importer)} ORDER BY score DESC`, 200)).rows as unknown as ExpRow[];
}
/** Sourced figures the supply lens shows beside the reader's assumptions: USGS vulnerability for the US, EU recycling rates for the EU; none for others. */
const EU_NAMES: Record<string, string> = {
  Aluminium: "aluminium", Antimony: "antimony", Arsenic: "arsenic", Baryte: "barite", Beryllium: "beryllium", Bismuth: "bismuth", Chromium: "chromium", Cobalt: "cobalt", Copper: "copper", Fluorspar: "fluorspar",
  "Graphite-natural": "graphite", Lead: "lead", Lithium: "lithium", Magnesium: "magnesium", Manganese: "manganese", Nickel: "nickel", Niobium: "niobium", Palladium: "palladium", "Phosphate rock": "phosphate",
  Platinum: "platinum", Dysprosium: "rare_earths", Erbium: "rare_earths", Neodymium: "rare_earths", Silver: "silver", Tantalum: "tantalum", Tellurium: "tellurium", "Titanium metal": "titanium",
  Tungsten: "tungsten", Vanadium: "vanadium", Zinc: "zinc",
};
export async function loadRefs(importer: string): Promise<Refs | null> {
  const kind: RefKind | null = importer === "USA" ? "us_vulnerability" : importer === "EU27" ? "eu_recycling" : null;
  if (!kind) return null;
  try {
    const rows = (await runReadOnlyQuery(kind === "us_vulnerability"
      ? "SELECT mineral_key AS mineral, commodity AS name, value::float8 AS value FROM markets.usgs_supply_risk WHERE parameter = 'EV' AND value IS NOT NULL ORDER BY commodity"
      : "SELECT material AS mineral, material AS name, value_numeric::float8 AS value FROM markets.rmis_indicators WHERE indicator = 'eolrir' AND value_numeric IS NOT NULL ORDER BY material", 200)).rows as unknown as Refs["values"];
    return { kind, values: rows.map((r) => ({ ...r, value: Number(r.value), mineral: kind === "eu_recycling" ? EU_NAMES[r.name] ?? "" : r.mineral })).filter((r) => r.mineral) };
  } catch (e) {
    console.error("[exposure] reference figures failed:", String(e).slice(0, 200));
    return null; // the lens works without them
  }
}
let matrixCache: { at: number; rows: ExpRow[] } | null = null;
/** All importer x stage rows (for the heat map); about 2,100 rows. */
export async function loadAllRows(): Promise<ExpRow[]> {
  if (matrixCache && Date.now() - matrixCache.at < 10 * 60_000) return matrixCache.rows;
  const rows = (await runReadOnlyQuery(`SELECT ${COLS} FROM markets.country_exposure WHERE imports_usd_m >= 1`, 5000)).rows as unknown as ExpRow[];
  matrixCache = { at: Date.now(), rows };
  return rows;
}
export async function loadMineralRows(mineral: string): Promise<ExpRow[]> {
  return (await runReadOnlyQuery(`SELECT ${COLS} FROM markets.country_exposure WHERE mineral = ${lit(mineral)} ORDER BY importer, stage_id`, 2000)).rows as unknown as ExpRow[];
}

const COUNTRY_ALIAS: Record<string, string> = {
  eu: "EU27", "eu27": "EU27", "eu-27": "EU27", "european union": "EU27", europe: "EU27", us: "USA", usa: "USA", "united states": "USA", america: "USA", "united states of america": "USA",
  uk: "GBR", britain: "GBR", "great britain": "GBR", "united kingdom": "GBR", korea: "KOR", "south korea": "KOR", "republic of korea": "KOR", japan: "JPN", china: "CHN", india: "IND",
  germany: "DEU", taiwan: "TWN", "chinese taipei": "TWN", russia: "RUS", turkey: "TUR", turkiye: "TUR", vietnam: "VNM", "viet nam": "VNM",
};
export function resolveImporter(q: string, summary: ExpSummary[]): ExpSummary | null {
  const s = q.trim().toLowerCase().replace(/^the /, "");
  if (!s) return null;
  const iso = COUNTRY_ALIAS[s] ?? s.toUpperCase();
  return summary.find((x) => x.importer === iso) ?? summary.find((x) => x.importer_name.toLowerCase() === s) ?? summary.find((x) => x.importer_name.toLowerCase().startsWith(s)) ?? null;
}
export const MINERALS: Record<string, string> = {
  aluminium: "aluminium", aluminum: "aluminium", bauxite: "aluminium", alumina: "aluminium", antimony: "antimony", arsenic: "arsenic", barite: "barite", baryte: "barite", beryllium: "beryllium",
  bismuth: "bismuth", chromium: "chromium", chromite: "chromium", cobalt: "cobalt", copper: "copper", fluorspar: "fluorspar", fluorite: "fluorspar", graphite: "graphite", lead: "lead", lithium: "lithium",
  magnesium: "magnesium", manganese: "manganese", nickel: "nickel", niobium: "niobium", palladium: "palladium", phosphate: "phosphate", platinum: "platinum", "rare earths": "rare_earths",
  "rare earth": "rare_earths", ree: "rare_earths", rees: "rare_earths", magnets: "rare_earths", neodymium: "rare_earths", silver: "silver", tantalum: "tantalum", tellurium: "tellurium", tin: "tin",
  titanium: "titanium", tungsten: "tungsten", vanadium: "vanadium", zinc: "zinc", zirconium: "zirconium",
};
export function resolveMineral(q: string): string | null {
  const s = q.trim().toLowerCase().replace(/_/g, " ");
  if (!s) return null;
  if (MINERALS[s]) return MINERALS[s];
  const k = Object.keys(MINERALS).find((m) => s.includes(m) || s.replace(/s$/, "") === m);
  return k ? MINERALS[k] : null;
}

type Out = { content: string; datasets: Dataset[]; evidence: Evidence[] };
const ev = (): Evidence[] => EXPOSURE_CREDITS.map((c) => ({ kind: "data", label: c, detail: "country exposure index" }) as Evidence);

export async function countryExposure(input: Record<string, unknown>): Promise<Out> {
  const basis: Basis = String(input.basis ?? "") === "2025" ? "2025" : "2024";
  const summary = await loadSummary();
  const cIn = String(input.country ?? input.importer ?? "").trim();
  const mIn = String(input.commodity ?? input.mineral ?? "").trim();
  const imp = cIn ? resolveImporter(cIn, summary) : null;
  if (cIn && !imp) return { content: `"${cIn}" is not among the ${summary.length} importers scored (US$50m a year or more of these imports; the EU-27 counts as one bloc, code EU27).`, datasets: [], evidence: [] };
  const mineral = mIn ? resolveMineral(mIn) : null;
  if (mIn && !mineral) return { content: `"${mIn}" is not one of the minerals in the exposure index (${[...new Set(Object.values(MINERALS))].join(", ").replace(/_/g, " ")}). Gallium, germanium, indium and rhenium are left out because their trade codes are shared.`, datasets: [], evidence: [] };
  const other = basis === "2025" ? "2024" : "2025";

  // ---- one country ---------------------------------------------------------------------------------------------------------------------
  if (imp) {
    let rows = await loadImporterRows(imp.importer);
    if (mineral) rows = rows.filter((r) => r.mineral === mineral);
    const ms = mineralScores(rows, basis);
    const statements = mineral
      ? rows.sort((a, b) => scoreOf(b, basis) - scoreOf(a, basis)).map((r) => `${driver(r, basis)} - score ${scoreOf(r, basis)} (${other}: ${scoreOf(r, other)})${r.controlled_suppliers ? `; restricted suppliers in 2024: ${r.controlled_suppliers}` : ""}${r.measures_2025 ? `; 2025: ${r.measures_2025}` : ""}.`)
      : countryStatements(imp, rows, basis, summary);
    const dataset: Dataset = {
      id: "exposure-" + imp.importer.toLowerCase() + "-" + Date.now().toString(36),
      title: `${imp.importer_name}: exposure by mineral stage (0-100; ${basis === "2025" ? "counting 2025 measures" : "restrictions in force in 2024"})`,
      columns: ["Mineral", "Stage", "Imports (US$m/yr, 2022-24)", "Top supplier", "Top share (%)", "From restricted suppliers 2024 (%)", "Of which ban/quota (%)", "Supplier HHI", "Score 2024", "Score with 2025 measures"],
      rows: [...rows].sort((a, b) => scoreOf(b, basis) - scoreOf(a, basis)).map((r) => [r.mineral_label, r.stage, Math.round(r.imports_usd_m * 10) / 10, r.top_supplier_name, r.top_supplier_share_pct, r.controlled_share_pct, r.ban_quota_share_pct, r.supplier_hhi, r.score, r.score_2025]),
      bars: { unit: "score (0-100)", legend: ["Score"], items: ms.slice(0, 12).map((r) => ({ label: `${r.mineral_label} (${r.stage})`, value: scoreOf(r, basis) })) },
    };
    return {
      content: JSON.stringify({ importer: imp.importer_name, basis: basis === "2025" ? "restrictions in force in 2024 plus listed 2025 measures" : "restrictions in force in 2024 (OECD)", mean_score: meanOf(imp, basis), mean_score_other_basis: meanOf(imp, other), statements, method: METHOD, page: `/tools/exposure?c=${imp.importer}`, credits: EXPOSURE_CREDITS }),
      datasets: [dataset], evidence: ev(),
    };
  }

  // ---- one mineral across importers ------------------------------------------------------------------------------------------------------
  if (mineral) {
    const rows = await loadMineralRows(mineral);
    const major = new Set(rankCountries(summary, basis).map((s) => s.importer));
    const best = new Map<string, ExpRow>();
    for (const r of rows) if (major.has(r.importer)) { const b = best.get(r.importer); if (!b || scoreOf(r, basis) > scoreOf(b, basis)) best.set(r.importer, r); }
    const list = [...best.values()].sort((a, b) => scoreOf(b, basis) - scoreOf(a, basis) || b.imports_usd_m - a.imports_usd_m);
    const label = rows[0]?.mineral_label ?? mineral;
    const statements = [
      `${label}: most exposed major importers (US$1bn+ a year of critical-mineral imports), highest-scoring stage each: ${list.slice(0, 8).map((r) => `${r.importer_name} ${scoreOf(r, basis)} (${driver(r, basis).replace(`${label} `, "")})`).join("; ")}.`,
      `Least exposed: ${list.slice(-4).map((r) => `${r.importer_name} ${scoreOf(r, basis)}`).join(", ")}.`,
      ...([...new Set(rows.map((r) => r.measures_2025).filter(Boolean))].length ? [`2025 measures counted in the 2025 view: ${[...new Set(rows.map((r) => (r.measures_2025 ?? "").replace(/ \(\d+% of these imports\)/g, "")).filter(Boolean))].join("; ")}.`] : []),
    ];
    return {
      content: JSON.stringify({ mineral: label, basis, statements, method: METHOD, page: `/tools/exposure?m=${mineral}`, credits: EXPOSURE_CREDITS }),
      datasets: [{ id: "exposure-" + mineral + "-" + Date.now().toString(36), title: `${label}: exposure of major importers (0-100, highest stage)`, columns: ["Importer", "Stage", "Imports (US$m/yr)", "Top supplier", "Top share (%)", "From restricted suppliers 2024 (%)", "Score 2024", "Score with 2025 measures"], rows: list.map((r) => [r.importer_name, r.stage, Math.round(r.imports_usd_m * 10) / 10, r.top_supplier_name, r.top_supplier_share_pct, r.controlled_share_pct, r.score, r.score_2025]) }],
      evidence: ev(),
    };
  }

  // ---- ranking of countries ------------------------------------------------------------------------------------------------------------
  const ranked = rankCountries(summary, basis);
  const statements = [
    `Most exposed major importers (US$1bn+ a year of these imports), mean score 0-100 ${basis === "2025" ? "counting 2025 measures" : "on restrictions in force in 2024"}: ${ranked.slice(0, 10).map((s) => `${s.importer_name} ${meanOf(s, basis)} (${basis === "2025" ? s.most_exposed_2025 : s.most_exposed})`).join("; ")}.`,
    `Largest importers by value (rank of ${ranked.length}): ${[...ranked].sort((a, b) => b.imports_usd_m - a.imports_usd_m).slice(0, 8).map((s) => `${s.importer_name} ${meanOf(s, basis)} (#${ranked.indexOf(s) + 1}, ${usd(s.imports_usd_m)}/yr; most exposed ${(basis === "2025" ? s.most_exposed_2025 : s.most_exposed).split("; ").slice(0, 2).join(", ")})`).join("; ")}.`,
    `Least exposed major importers: ${ranked.slice(-5).map((s) => `${s.importer_name} ${meanOf(s, basis)}`).join(", ")}.`,
    `Smaller importers can score higher (one or two suppliers for everything) but import little: ${[...summary].filter((s) => s.imports_usd_m < MAJOR_USD_M).sort((a, b) => meanOf(b, basis) - meanOf(a, basis)).slice(0, 4).map((s) => `${s.importer_name} ${meanOf(s, basis)} (${usd(s.imports_usd_m)}/yr)`).join(", ")}.`,
  ];
  return {
    content: JSON.stringify({ basis, statements, method: METHOD, page: "/tools/exposure", heat_map: "/tools/exposure/heatmap", credits: EXPOSURE_CREDITS }),
    datasets: [{ id: "exposure-rank-" + Date.now().toString(36), title: `Country exposure index: major importers (mean 0-100; ${basis === "2025" ? "with 2025 measures" : "2024 restrictions"})`, columns: ["Importer", "Imports (US$bn/yr)", "Mean score 2024", "Mean score with 2025 measures", "Minerals scoring 50+", "Minerals imported", "Most exposed"], rows: ranked.map((s) => [s.importer_name, Math.round(s.imports_usd_m / 100) / 10, s.mean_score, s.mean_score_2025, highOf(s, basis), s.minerals_imported, basis === "2025" ? s.most_exposed_2025 : s.most_exposed]), bars: { unit: "mean score (0-100)", legend: ["Mean score"], items: ranked.slice(0, 12).map((s) => ({ label: s.importer_name, value: meanOf(s, basis) })) } }],
    evidence: ev(),
  };
}
