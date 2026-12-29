import { runReadOnlyQuery } from "@/lib/db";
import { buildProjects, CURRENCIES, LB_PER_T, type Excluded, type Fx, type Product, type Project, type RawProject } from "@/lib/pricewar";

// Server side of the price-war test (/tools/price-war, /api/price-war): the latest study of each copper, lithium and graphite project (the same view as the
// chat's project answers), BIS monthly average exchange rates, and the latest market price we hold for each product.

export const PRICE_WAR_CREDITS = [
  "Project economics: the technical reports and company announcements named on each row",
  "Exchange rates: Bank for International Settlements, US dollar exchange rates (WS_XRU), BIS Data Portal",
  "Copper price: World Bank Commodity Price Data (Pink Sheet), CC BY 4.0",
  "Lithium carbonate and graphite prices: US Geological Survey, Mineral Commodity Summaries 2026",
];

const SQL = `SELECT v.project_id, v.project, v.company, v.status, v.primary_commodity AS commodity, v.study_date::text AS study_date, v.npv_posttax, v.irr_posttax, v.initial_capex, d.title, d.source_url,
    (WITH RECURSIVE up AS (
       SELECT j.jurisdiction_id, j.parent_jurisdiction_id, j.name, j.level FROM core.jurisdictions j WHERE j.jurisdiction_id = p.jurisdiction_id
       UNION ALL SELECT j.jurisdiction_id, j.parent_jurisdiction_id, j.name, j.level FROM up JOIN core.jurisdictions j ON j.jurisdiction_id = up.parent_jurisdiction_id)
     SELECT name FROM up WHERE level = 'COUNTRY' LIMIT 1) AS country,
    (SELECT json_agg(json_build_object('t', CASE x.fact_type WHEN 'fs_price_assumption' THEN 'price' WHEN 'fs_annual_production' THEN 'output' WHEN 'fs_mine_life' THEN 'life' WHEN 'fs_c1_cost' THEN 'c1' ELSE 'aisc' END,
         'v', x.fact_value_numeric, 'u', x.fact_value_unit) ORDER BY x.extracted_fact_id)
       FROM docs.extracted_facts x WHERE x.document_id = v.study_document_id AND x.project_id = v.project_id AND x.fact_value_numeric IS NOT NULL
        AND x.fact_type IN ('fs_price_assumption', 'fs_annual_production', 'fs_mine_life', 'fs_c1_cost', 'fs_aisc')) AS facts
  FROM core.v_project_latest_study v JOIN core.projects p USING (project_id) LEFT JOIN docs.documents d ON d.document_id = v.study_document_id
  WHERE v.primary_commodity IN ('Cu', 'Li') OR v.primary_commodity IS NULL ORDER BY v.project_id`;
const FX_SQL = `SELECT currency, to_char(period_start, 'YYYY-MM') AS month, rate_per_usd::float AS rate FROM markets.fx_rates
  WHERE frequency = 'monthly' AND collection = 'average' AND period_start >= '2010-01-01' AND rate_per_usd > 0 AND currency IN (${CURRENCIES.map((c) => `'${c}'`).join(",")}) ORDER BY currency, period_start`;
const SERIES: { product: Product; name: string; factor: number; label: string; monthly?: boolean }[] = [
  { product: "copper", name: "Copper (World Bank Pink Sheet)", factor: 1 / LB_PER_T, label: "World Bank", monthly: true },
  { product: "carbonate", name: "Lithium: Price, annual average-real, battery-grade lithium carbonate, dollars per metric ton", factor: 1, label: "USGS average" },
  { product: "graphite", name: "Graphite (Natural): Price, average unit value of imports, dollars per metric ton at foreign ports: Flake", factor: 1, label: "USGS, US flake imports" },
];
const PRICE_SQL = `SELECT DISTINCT ON (s.series_name) s.series_name AS name, p.value::float AS value, to_char(p.period_end, 'YYYY-MM') AS month
  FROM markets.price_series s JOIN markets.prices p USING (series_id) WHERE s.series_name IN (${SERIES.map((s) => `'${s.name}'`).join(",")}) AND p.value IS NOT NULL ORDER BY s.series_name, p.period_end DESC`;

export type Recent = { price: number; label: string };
export type PriceWarData = { projects: Project[]; excluded: Excluded[]; recent: Partial<Record<Product, Recent>>; credits: string[] };
let cache: { at: number; data: PriceWarData } | null = null;
export async function loadPriceWar(): Promise<PriceWarData> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.data;
  const [s, f, pr] = await Promise.all([runReadOnlyQuery(SQL, 2000), runReadOnlyQuery(FX_SQL, 5000), runReadOnlyQuery(PRICE_SQL, 50)]);
  const fx: Fx = {};
  for (const r of f.rows as { currency: string; month: string; rate: number }[]) (fx[r.currency.trim()] ??= []).push({ month: r.month, rate: r.rate });
  const recent: PriceWarData["recent"] = {};
  for (const x of SERIES) {
    const r = (pr.rows as { name: string; value: number; month: string }[]).find((y) => y.name === x.name);
    if (r) recent[x.product] = { price: r.value * x.factor, label: `${x.label}, ${x.monthly ? new Date(`${r.month}-15T00:00:00Z`).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : r.month.slice(0, 4)}` };
  }
  const data = { ...buildProjects(s.rows as unknown as RawProject[], fx), recent, credits: PRICE_WAR_CREDITS };
  cache = { at: Date.now(), data };
  return data;
}
