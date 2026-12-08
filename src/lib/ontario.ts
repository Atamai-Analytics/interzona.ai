import { getPool } from "@/lib/db";

// Ontario Mineral Inventory (OMI), used under King's Printer for Ontario licence C/N 0275/26/A (Interzona.ai LLC; in force from Ontario's
// countersignature). The licence (s. 2.1-2.3) requires the citation below AND the copyright legend on the same page wherever OMI data appear:
// answers, Sources, map pop-ups and downloads. No Ontario logos (s. 2.4). Loaded by lithosurfer-work/gold_schema/load_ontario_omi.py
// (source systems ONTARIO_OMI and ONTARIO_OMI_RESOURCES; every OMI fact in a comment also carries the citation).
// Update OMI_UPDATE / OMI_YEAR when the data are refreshed.

export const OMI_UPDATE = "December 2026";
export const OMI_YEAR = 2026;
export const OMI_ACCESSED = "December 7, 2026";
export const OMI_CITATION =
  `Ontario Geological Survey ${OMI_YEAR}. Ontario Mineral Inventory; Ontario Geological Survey, online database, ${OMI_UPDATE}, ` +
  `www.hub.geologyontario.mines.gov.on.ca. [accessed ${OMI_ACCESSED}]`;
export const OMI_LEGEND = `© King's Printer for Ontario, ${OMI_YEAR}. Reproduced with permission.`;
export const OMI_DATA_LABEL = `${OMI_CITATION}. ${OMI_LEGEND}`;
export const OMI_POPUP = `Source: Ontario Geological Survey, Ontario Mineral Inventory. ${OMI_LEGEND}`;
export const OMI_SQL = /ontario_omi/i;
const OMI_TEXT = /Ontario Mineral Inventory|ONTARIO_OMI/i;

let cache: { at: number; ids: Set<number> } | null = null;

/** Occurrence ids that carry OMI data (new OMI records, and other records the OMI facts were attached to). Cached for 10 minutes. */
export async function omiOccurrenceIds(): Promise<Set<number>> {
  if (cache && Date.now() - cache.at < 600_000) return cache.ids;
  try {
    const r = await getPool().query("SELECT entity_id FROM core.external_ids WHERE entity_type = 'OCCURRENCE' AND source_system = 'ONTARIO_OMI'");
    cache = { at: Date.now(), ids: new Set(r.rows.map((x) => Number(x.entity_id))) };
  } catch {
    cache = { at: Date.now(), ids: cache?.ids ?? new Set() };
  }
  return cache.ids;
}

/** True when a result row shows OMI data (by its occurrence id, its source system, or OMI text in a comment). */
export function isOmiRow(row: Record<string, unknown>, ids: Set<number>): boolean {
  for (const k of ["occurrence_id", "occ_id"]) {
    const v = row[k];
    if ((typeof v === "number" || typeof v === "string") && ids.has(Number(v))) return true;
  }
  for (const v of Object.values(row)) if (typeof v === "string" && OMI_TEXT.test(v)) return true;
  return false;
}

/** True when any tool result (JSON text) contains OMI data: OMI text, or an occurrence id that carries OMI data. */
export function textUsesOmi(text: string, ids: Set<number>): boolean {
  if (OMI_TEXT.test(text)) return true;
  if (ids.size === 0) return false;
  for (const m of text.matchAll(/"(?:occurrence_id|occ_id)"\s*:\s*"?(\d+)/g)) if (ids.has(Number(m[1]))) return true;
  return false;
}
