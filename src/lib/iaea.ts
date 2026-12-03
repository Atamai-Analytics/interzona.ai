import { getPool } from "@/lib/db";

// IAEA World Distribution of Uranium Deposits (2018), used with IAEA permission for the PROTOTYPE only (3 Dec 2026). Our commitments to the
// IAEA: every answer that uses these data carries the credit with the landing-page link and the UDEPO ids, a note that resources are IAEA
// ranges and locations approximate, and an AI disclaimer; the same credit appears under tables, in map pop-ups and in downloads.
// Before any paid launch, ask the IAEA again (Licence_Evidence/IAEA_UDEPO/EVIDENCE.md).

export const IAEA_URL = "https://www.iaea.org/publications/12314/world-distribution-of-uranium-deposits";
export const IAEA_CREDIT = "IAEA, World Distribution of Uranium Deposits, 2nd ed. (STI/PUB/1800), © IAEA 2018";
export const IAEA_DATA_LABEL = `${IAEA_CREDIT}, ${IAEA_URL} (used with IAEA permission)`;
export const IAEA_POPUP = "Source: IAEA, World Distribution of Uranium Deposits (2018); position approximate (~3 km)";
export const IAEA_SQL = /iaea_uranium_deposits|iaea_udepo|\budepo/i;

let cache: { at: number; ids: Set<number> } | null = null;

/** Occurrence ids created from the IAEA map (records that exist only because of the IAEA data). Cached for 10 minutes. */
export async function iaeaOccurrenceIds(): Promise<Set<number>> {
  if (cache && Date.now() - cache.at < 600_000) return cache.ids;
  try {
    const r = await getPool().query("SELECT occurrence_id FROM core.iaea_uranium_deposits WHERE link_method = 'new_occurrence' AND occurrence_id IS NOT NULL");
    cache = { at: Date.now(), ids: new Set(r.rows.map((x) => Number(x.occurrence_id))) };
  } catch {
    cache = { at: Date.now(), ids: cache?.ids ?? new Set() };
  }
  return cache.ids;
}

/** True when a row is an IAEA-derived record (by its occurrence id, or by the IAEA text in its comments). */
export function isIaeaRow(row: Record<string, unknown>, ids: Set<number>): boolean {
  for (const k of ["occurrence_id", "occ_id"]) {
    const v = row[k];
    if ((typeof v === "number" || typeof v === "string") && ids.has(Number(v))) return true;
  }
  if (row.udepo_id !== undefined && row.udepo_id !== null) return true;
  for (const v of Object.values(row)) if (typeof v === "string" && v.includes("World Distribution of Uranium Deposits")) return true;
  return false;
}
