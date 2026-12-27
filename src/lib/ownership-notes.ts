// Our own dated notes on who owns a site now (core.occurrence_ownership.link_note), put in front of the model when a question asks who owns a named site, or whether it is still open.
// Instructions alone were not enough (26 Dec 2026): asked "Does ArcelorMittal still own the Taranto steel plant?", the assistant went straight to the web and never read our note.

export type NoteRow = { site: string; country: string | null; owner_name: string; as_of_year: number | null; note: string };

const OWNER_CUE = /\b(own|owns|owned|owner|owners|ownership|belongs?|sold|sell|selling|bought|buyer|acquir\w*|acquisition|divest\w*|stakes?|shareholders?|controls?|controlled|operates?|operated|operator|runs?|running|still (?:have|has|hold|holds|part of|producing|open|active|mining|in production)|operating|closed|closure|shut)\b/i;
// Words that describe a site rather than name it.
const GENERIC = new Set(
  "mine mines plant plants smelter smelters refinery refineries operation operations project complex facility other steel platinum copper cobalt gold zinc gypsum bauxite ferronickel leach electrowinning solvent extraction concentration dredging open pit dry quarry and in at near the of west heap".split(" ")
);
// Too common on their own: the question must contain "<word> mine".
const NEEDS_MINE = new Set(["union", "thompson"]);
const SKIP_SITE = /^other\b|^new zealand\b/i;
// Notes about how a row was read rather than about who owns the site.
const SKIP_NOTE = /^(different company|joint-venture string|mismatch in the source)/i;

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The distinctive part of a site name: "Plant in Taranto" -> "taranto", "Nkana Mine (Mindola- open Pit)" -> "nkana". Empty when nothing usable is left. */
export function siteKey(name: string): string {
  if (SKIP_SITE.test(name)) return "";
  const words = norm(name.replace(/\([^)]*\)/g, " ").split(",")[0]).split(" ").filter((w) => w && !GENERIC.has(w));
  const key = words.join(" ");
  if (key.length < 4) return "";
  return NEEDS_MINE.has(key) ? `${key} mine` : key;
}

export const asksAboutOwner = (question: string): boolean => OWNER_CUE.test(question);

/** Rows whose site is named in the question; one row per site and note. */
export function matchOwnershipNotes(question: string, rows: NoteRow[], max = 8): NoteRow[] {
  if (!asksAboutOwner(question)) return [];
  const q = ` ${norm(question)} `;
  const seen = new Set<string>();
  const out: NoteRow[] = [];
  for (const r of rows) {
    const key = siteKey(r.site);
    if (!key || SKIP_NOTE.test(r.note) || !q.includes(` ${key} `)) continue;
    const id = `${key}|${r.owner_name}|${r.note}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(r);
    if (out.length >= max) break;
  }
  return out;
}

export function ownershipNoteText(rows: NoteRow[]): string {
  if (!rows.length) return "";
  return [
    "OWNERSHIP AND CLOSURE NOTES FROM OUR DATABASE, LOOKED UP FOR THIS QUESTION. They were checked in December 2026 against the source given and are newer than the published owner beside them. " +
      "State what they say, with the date, as what our records show, and link the source. They outrank the published owner. Do not say these facts are unclear or could not be confirmed. " +
      "Where a note itself says pending, being sold, unclear or not confirmed, keep that, and make one web search for later news before answering (say it is later news, with its date). Otherwise a web search is not needed. Ignore a note if the question is about a different site with the same name.",
    ...rows.map((r) => `- ${r.site}${r.country ? `, ${r.country}` : ""}: owner as published${r.as_of_year ? ` for ${r.as_of_year}` : ""}: ${r.owner_name}. Our note: ${r.note}`),
  ].join("\n");
}
