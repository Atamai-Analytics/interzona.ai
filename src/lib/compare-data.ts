import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { compareSources, sourceStatements, listMatrix, listStatements, mineralName, SOURCE_PAIRS, type IeaRow, type ListRow, type UsgsRow } from "@/lib/compare";

// Server side of the policy/source comparison (/tools/compare, /api/compare) and the compare_sources chat tool.

export const COMPARE_CREDITS = [
  "USGS (2026), Mineral Commodity Summaries 2026 (US Government work, public domain)",
  "IEA (2026), Global Critical Minerals Outlook 2026, Critical Minerals Data Explorer (CC BY 4.0)",
  "National critical-mineral lists transcribed by Interzona from the official documents in the library (each list links to its document)",
];

let cache: { at: number; usgs: UsgsRow[]; iea: IeaRow[]; lists: ListRow[] } | null = null;
export async function loadCompare() {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache;
  const pairs = SOURCE_PAIRS.map((p) => `('${p.usgs[0].replace(/'/g, "''")}','${p.usgs[1]}')`).join(",");
  const usgs = (await runReadOnlyQuery(`SELECT g.commodity, g.stage, g.data_year, core.iso3_of(c.country) AS iso3, c.country, c.value_num::float AS value, c.share_pct::float AS share, c.row_kind, g.unit, g.flags
    FROM markets.supply_concentration g JOIN markets.supply_concentration_countries c USING (group_id)
    WHERE g.is_active AND (g.commodity, g.stage) IN (${pairs}) AND g.data_year = (SELECT max(data_year) FROM markets.supply_concentration WHERE is_active AND commodity = 'Copper' AND stage = 'mine_production')`, 3000)).rows as unknown as UsgsRow[];
  const iea = (await runReadOnlyQuery(`SELECT mineral, stage, iso3, country, row_kind, value::float AS value FROM markets.iea_cm_supply WHERE case_name = 'base case' AND year = 2025 AND unit = 'kt'`, 1000)).rows as unknown as IeaRow[];
  let lists: ListRow[] = [];
  try {
    lists = (await runReadOnlyQuery(`SELECT l.jurisdiction, l.list, l.year, l.document_id, l.page, l.mineral_key, l.element, l.as_published, d.title AS doc_title
      FROM markets.critical_mineral_lists l LEFT JOIN docs.documents d ON d.document_id = l.document_id ORDER BY l.jurisdiction, l.list`, 3000)).rows as unknown as ListRow[];
  } catch { lists = []; }
  cache = { at: Date.now(), usgs, iea, lists };
  return cache;
}

type Out = { content: string; datasets: Dataset[]; evidence: Evidence[] };

export async function compareSourcesTool(input: Record<string, unknown>): Promise<Out> {
  const { usgs, iea, lists } = await loadCompare();
  const what = String(input.what ?? "").toLowerCase();
  const m = String(input.commodity ?? input.mineral ?? "").toLowerCase().trim();
  const j = String(input.jurisdictions ?? "").trim();
  const out: Record<string, unknown> = { page: "/tools/compare", credits: COMPARE_CREDITS };
  const datasets: Dataset[] = [];
  if (what !== "lists") {
    let cs = compareSources(usgs, iea);
    if (m) cs = cs.filter((c) => c.key.startsWith(/rare|ree/.test(m) ? "ree" : m.replace(/s$/, "")));
    out.sources = cs.length ? { statements: sourceStatements(cs), pairs: cs.map((c) => ({ label: c.label, usgs_year: c.usgsYear, usgs_world_kt: c.usgsWorldKt, iea_world_kt: c.ieaWorldKt, disagreement_points: c.dissimilarityPts, rows: c.rows.slice(0, 10) })) } : `USGS-IEA comparison covers ${SOURCE_PAIRS.map((p) => p.label.toLowerCase()).join(", ")}.`;
    if (cs.length) datasets.push({ id: "src-compare-" + Date.now().toString(36), title: "USGS vs IEA: country shares of world output, 2025 (%)", columns: ["Mineral and stage", "Country", "USGS share (%)", "IEA share (%)", "Difference (points)", "USGS (kt)", "IEA (kt)"], rows: cs.flatMap((c) => c.rows.slice(0, 8).map((r) => [c.label, r.country, r.usgsPct, r.ieaPct, r.diffPts, r.usgsKt, r.ieaKt])) });
  }
  if (what !== "sources") {
    if (!lists.length) out.lists = "The critical-mineral list comparison is not loaded.";
    else {
      const mx = listMatrix(lists);
      const only = j ? mx.lists.filter((l) => j.toLowerCase().split(/[,;]| and /).some((x) => x.trim() && l.jurisdiction.toLowerCase().includes(x.trim()))).map((l) => l.id) : undefined;
      const st = listStatements(mx, only && only.length ? only : undefined);
      const mm = m ? mx.minerals.find((x) => x.key === m.replace(/ /g, "_") || mineralName(x.key).toLowerCase() === m || (/rare|ree/.test(m) && x.key === "rare_earths")) : undefined;
      out.lists = { statements: st, mineral: mm ? { mineral: mineralName(mm.key), on_lists: mm.on, as_published: mm.published, not_on: mx.lists.filter((l) => !mm.on.includes(l.id)).map((l) => l.id) } : undefined, lists: mx.lists.map((l) => ({ list: l.id, year: l.year, entries: l.count, document_id: l.document_id })) };
      datasets.push({ id: "list-compare-" + Date.now().toString(36), title: "Critical-mineral lists compared (1 = on the list)", columns: ["Mineral", ...mx.lists.map((l) => `${l.jurisdiction} ${l.list} (${l.year})`), "Lists"], rows: mx.minerals.map((x) => [mineralName(x.key), ...mx.lists.map((l) => (x.on.includes(l.id) ? 1 : 0)), x.on.length]) });
    }
  }
  return { content: JSON.stringify(out), datasets, evidence: COMPARE_CREDITS.map((c) => ({ kind: "data", label: c, detail: "policy and source comparison" }) as Evidence) };
}
