// Which source to credit for mine production figures. Two sources share the core.mine_production* tables: Jasansky et al. (2000-2020, CC BY, so the
// credit is a licence condition) and Kazatomprom's own annual reports (2022 on, site_id 'KAP-...'). The rows that came back decide, not the query.
// When a row does not show its source, Jasansky is credited, so a required credit is never lost.
const TABLES = /\bcore\.mine_production/i;
const KAP_ID = /KAP-|kap_iar|Kazatomprom|\(SMCC\)/i;
const KAZAKH = /KAP-|Kazak|Kazatom|SMCC/i;
const NOT_KAP = /\bnot\s+i?like\s+'KAP-/i;

/** A figure for 2022 or later cannot be Jasansky's: a year column, or a column named after the year. */
function after2021(row: Record<string, unknown>): boolean {
  return Object.entries(row).some(([k, v]) => v !== null && ((/year|^yr$/i.test(k) && Number(v) >= 2022) || /(^|\D)20(2[2-9]|[3-9]\d)(\D|$)/.test(k)));
}

export function mineProductionCredits(sql: string, resultText: string): ("kazatomprom" | "jasansky")[] {
  if (!TABLES.test(sql)) return [];
  let rows: Record<string, unknown>[] | null = null;
  try {
    const parsed = JSON.parse(resultText) as { rows?: unknown };
    if (Array.isArray(parsed.rows)) rows = parsed.rows as Record<string, unknown>[];
  } catch { /* not readable: fall back to the query below */ }
  if (rows && rows.length === 0) return [];
  if (NOT_KAP.test(sql)) return ["jasansky"];
  if (/KAP-/i.test(sql)) return ["kazatomprom"];
  const context = KAZAKH.test(sql);
  if (!rows) return context ? ["kazatomprom", "jasansky"] : ["jasansky"];
  const out = new Set<"kazatomprom" | "jasansky">();
  for (const r of rows) {
    const text = JSON.stringify(r), kazakh = context || KAZAKH.test(text);
    if (KAP_ID.test(text) || (kazakh && after2021(r))) out.add("kazatomprom");
    else { out.add("jasansky"); if (kazakh) out.add("kazatomprom"); }
  }
  return [...out];
}
