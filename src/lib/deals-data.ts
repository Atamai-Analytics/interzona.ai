import { runReadOnlyQuery } from "@/lib/db";
import { DEALS } from "@/lib/deals";

// Server side of the deal check (/tools/deals, /api/deals): shares of world output, US import sources and the starting prices behind the hand-read deals.

export const DEAL_CREDITS = [
  "Deal terms: the sources named on each deal, in our own words",
  "Output by country and US import sources: US Geological Survey, Mineral Commodity Summaries 2026",
  "Copper price: World Bank Commodity Price Data (Pink Sheet), CC BY 4.0",
  "Rare-earth price: US Geological Survey",
];
const q = (a: string[]) => a.map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
const minerals = [...new Set(DEALS.flatMap((d) => d.shares.map((s) => s.commodity)))], bought = [...new Set(DEALS.flatMap((d) => (d.imports ?? []).map((i) => i.commodity)))], series = [...new Set(DEALS.flatMap((d) => (d.term ? [d.term.series] : [])))];
const PICK = `commodity IN (${q(minerals)}) AND stage IN ('mine', 'refinery') AND value_t IS NOT NULL AND year >= 2020`;
// The latest year is worked out once per mineral and stage; as a lookup inside each row it took longer than the 15-second limit.
const OUTPUT_SQL = `WITH latest AS MATERIALIZED (SELECT commodity, stage, max(year) AS year FROM markets.production_by_country WHERE ${PICK} AND place_kind = 'world' GROUP BY 1, 2)
  SELECT p.commodity, p.stage, p.country, p.year::int AS year, p.value_t::float AS v FROM (SELECT * FROM markets.production_by_country WHERE ${PICK} AND place_kind IN ('country', 'world')) p JOIN latest l USING (commodity, stage, year)`;
const IMPORT_SQL = `SELECT commodity, product_form AS form, period, country, share_text AS share FROM markets.us_import_sources WHERE commodity IN (${q(bought)}) ORDER BY share_pct DESC NULLS LAST`;
const PRICE_SQL = `SELECT DISTINCT ON (s.series_name) s.series_name AS name, s.frequency = 'monthly' AS monthly, p.value::float AS v, to_char(p.period_end, 'YYYY-MM') AS month
  FROM markets.price_series s JOIN markets.prices p USING (series_id) WHERE s.series_name IN (${q(series)}) AND p.value IS NOT NULL ORDER BY s.series_name, p.period_end DESC`;

export type DealData = {
  /** output["Cobalt|mine"]["World"] = tonnes */
  output: Record<string, { year: number; t: Record<string, number> }>; imports: Record<string, { period: string; from: { country: string; share: string }[] }>;
  prices: Record<string, { v: number; month: string; monthly: boolean }>; credits: string[];
};
let cache: { at: number; data: DealData } | null = null;
export async function loadDeals(): Promise<DealData> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.data;
  const [o, i, p] = await Promise.all([runReadOnlyQuery(OUTPUT_SQL, 5000), runReadOnlyQuery(IMPORT_SQL, 5000), runReadOnlyQuery(PRICE_SQL, 5000)]);
  const data: DealData = { output: {}, imports: {}, prices: {}, credits: DEAL_CREDITS };
  for (const r of o.rows as { commodity: string; stage: string; country: string; year: number; v: number }[]) (data.output[`${r.commodity}|${r.stage}`] ??= { year: r.year, t: {} }).t[r.country.replace(/[0-9]+$/, "")] = r.v;
  for (const r of i.rows as { commodity: string; form: string; period: string; country: string; share: string }[]) (data.imports[`${r.commodity}|${r.form}`] ??= { period: r.period, from: [] }).from.push({ country: r.country, share: r.share });
  for (const r of p.rows as { name: string; monthly: boolean; v: number; month: string }[]) data.prices[r.name] = { v: r.v, month: r.month, monthly: r.monthly };
  cache = { at: Date.now(), data };
  return data;
}
