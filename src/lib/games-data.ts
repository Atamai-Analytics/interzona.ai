import { runReadOnlyQuery } from "@/lib/db";
import type { History, HistoryRow } from "@/lib/games";

// Server side of the history panel on /tools/games: export bans and quotas by year from the OECD inventory. The Decision Lab brief's query, plus a count
// that leaves out scrap and waste products, because most recorded bans are on scrap metal.

const SCRAP = String.raw`coalesce(x.hs6_description, '') ~* '\m(scrap|waste|ash|ashes|slag|residues?)\M'`;
const HARD = `x.measure_type IN ('Export prohibition', 'Export quota')`;
const SQL = `SELECT m.mineral, x.year, count(DISTINCT (x.country_iso3, m.mineral)) FILTER (WHERE ${HARD} AND NOT (${SCRAP}))::int AS ores,
    count(DISTINCT (x.country_iso3, m.mineral)) FILTER (WHERE ${HARD})::int AS hard, count(DISTINCT (x.country_iso3, m.mineral))::int AS any
  FROM markets.export_restrictions x JOIN markets.risk_minerals m ON x.commodity = ANY (m.restriction_commodities)
  GROUP BY GROUPING SETS ((x.year), (m.mineral, x.year)) ORDER BY m.mineral NULLS FIRST, x.year`;

let cache: { at: number; data: History } | null = null;
export async function loadHistory(): Promise<History> {
  if (cache && Date.now() - cache.at < 60 * 60_000) return cache.data;
  const [r, m, s] = await Promise.all([
    runReadOnlyQuery(SQL, 5000),
    runReadOnlyQuery("SELECT mineral AS key, label FROM markets.risk_minerals ORDER BY label", 200),
    runReadOnlyQuery("SELECT (SELECT count(DISTINCT country_iso3)::int FROM markets.export_restrictions) AS countries, (SELECT attribution_text FROM core.data_sources WHERE source_system = 'OECD_EXPORT_RESTRICTIONS' LIMIT 1) AS credit", 1),
  ]);
  const rows = r.rows as unknown as HistoryRow[], years = rows.map((x) => x.year), seen = new Set(rows.map((x) => x.mineral));
  const data: History = {
    rows, minerals: (m.rows as unknown as History["minerals"]).filter((x) => seen.has(x.key)), countries: Number(s.rows[0]?.countries ?? 0),
    credit: String(s.rows[0]?.credit ?? "OECD, Inventory of Export Restrictions on Critical Raw Materials"), from: Math.min(...years), to: Math.max(...years),
  };
  cache = { at: Date.now(), data };
  return data;
}
