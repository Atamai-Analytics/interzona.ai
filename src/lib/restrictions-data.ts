import { runReadOnlyQuery } from "@/lib/db";
import { CASES, type Output, type Series } from "@/lib/restrictions";

// Server side of the restriction history (/tools/restrictions, /api/restrictions): the price series and mine or refinery output behind the hand-picked cases.

export const RESTRICTION_CREDITS = [
  "Monthly metal prices: World Bank Commodity Price Data (Pink Sheet), CC BY 4.0",
  "Yearly prices and output by country: US Geological Survey, Mineral Commodity Summaries (2015 to 2026 editions), Data Series 140 and Data Series 896",
  "Restriction dates: the sources named on each case, compared with the OECD Inventory of Export Restrictions on Industrial Raw Materials",
  "Regional price gaps: IEA, Global Critical Minerals Outlook 2026",
];
/** The metals that stand for "prices in general". */
export const METALS = ["Aluminum", "Copper", "Lead", "Nickel", "Tin", "Zinc"].map((m) => `${m} (World Bank Pink Sheet)`);

const q = (a: string[]) => a.map((s) => `'${s.replace(/'/g, "''")}'`).join(",");
const names = [...new Set([...METALS, ...CASES.flatMap((c) => (c.series ? [c.series] : []))])], minerals = [...new Set(CASES.map((c) => c.commodity))];
const PRICE_SQL = `SELECT s.series_name AS name, s.frequency = 'monthly' AS monthly, extract(year FROM p.period_end)::int AS y, extract(month FROM p.period_end)::int AS m, p.value::float AS v
  FROM markets.price_series s JOIN markets.prices p USING (series_id) WHERE s.series_name IN (${q(names)}) AND p.period_end >= '2006-01-01' AND p.value IS NOT NULL ORDER BY s.series_name, p.period_end`;
const OUTPUT_SQL = `SELECT commodity, regexp_replace(country, '[0-9]+$', '') AS country, year::int AS y, value_t::float AS v FROM markets.production_by_country
  WHERE commodity IN (${q(minerals)}) AND stage = CASE WHEN commodity IN ('Gallium', 'Germanium', 'Bismuth') THEN 'refinery' ELSE 'mine' END AND year >= 2008 AND value_t IS NOT NULL ORDER BY commodity, country, year`;

export type RestrictionData = { prices: Record<string, Series>; output: Record<string, Output>; metals: string[]; credits: string[] };
let cache: { at: number; data: RestrictionData } | null = null;
export async function loadRestrictions(): Promise<RestrictionData> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.data;
  const [p, o] = await Promise.all([runReadOnlyQuery(PRICE_SQL, 5000), runReadOnlyQuery(OUTPUT_SQL, 5000)]);
  const prices: RestrictionData["prices"] = {}, output: RestrictionData["output"] = {};
  for (const r of p.rows as { name: string; monthly: boolean; y: number; m: number; v: number }[]) (prices[r.name] ??= { monthly: r.monthly, points: [] }).points.push({ t: r.monthly ? r.y + (r.m - 1) / 12 : r.y, v: r.v });
  for (const r of o.rows as { commodity: string; country: string; y: number; v: number }[]) ((output[r.commodity] ??= {})[r.country] ??= []).push({ t: r.y, v: r.v });
  const data = { prices, output, metals: METALS, credits: RESTRICTION_CREDITS };
  cache = { at: Date.now(), data };
  return data;
}
