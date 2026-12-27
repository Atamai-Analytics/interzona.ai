import { runReadOnlyQuery } from "@/lib/db";
import { asksAboutOwner, matchOwnershipNotes, ownershipNoteText, type NoteRow } from "@/lib/ownership-notes";

const TTL_MS = 10 * 60_000;
let cached: { at: number; rows: NoteRow[] } | null = null;

async function load(): Promise<NoteRow[]> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.rows;
  const { rows } = await runReadOnlyQuery(
    `SELECT o.name AS site, o.country_name AS country, w.owner_name, w.as_of_year, w.link_note AS note
     FROM core.occurrence_ownership w JOIN core.occurrences o ON o.occurrence_id = w.occurrence_id
     WHERE w.is_active AND w.link_note IS NOT NULL ORDER BY o.name, w.as_of_year DESC NULLS LAST, w.ownership_id`,
    2000
  );
  cached = { at: Date.now(), rows: rows as NoteRow[] };
  return cached.rows;
}

/** The note text for this question, or "" (also when the lookup fails or takes over 3 seconds: the answer must not depend on it). */
export async function ownershipNoteFor(question: string): Promise<string> {
  if (!asksAboutOwner(question)) return "";
  try {
    const rows = await Promise.race([load(), new Promise<NoteRow[]>((resolve) => setTimeout(() => resolve([]), 3000))]);
    return ownershipNoteText(matchOwnershipNotes(question, rows));
  } catch (e) {
    console.error("[ownership notes]", e instanceof Error ? e.message : e);
    return "";
  }
}
