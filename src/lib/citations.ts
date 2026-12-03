// Which library documents an answer actually drew on. Every document the assistant SEARCHED is collected as evidence while it works;
// once the answer is written, keep only the ones it names (by author, organisation or title), so "Sources" does not credit documents
// that contributed nothing. The prompt asks the assistant to name each document it uses (authors / organisation and year), which is
// what makes this match reliable. If the answer names none of the searched documents, the caller keeps them all rather than
// silently dropping a source.

const ACRONYM_STOP = new Set(["CC", "BY", "NC", "ND", "SA", "PDF", "OCR", "TRL", "US", "USA", "EU", "UK", "LCE", "REE", "NI", "PE", "AI", "GIS", "II", "III", "IV", "PP", "ED"]);
const NAME_STOP = new Set(["Interzona", "Summary", "Internal", "The", "And", "For", "With", "From", "Staff", "Policy", "Departments", "Department", "Report", "Notes", "Compiled", "Source", "Primary", "Not", "Own", "Words", "Revised", "Version", "Volume", "Issue", "Analysis", "Self", "Published", "Rights", "Reserved", "Date", "Stated", "Extracted", "Text", "Scanned",
  // generic company / topic words that do not identify a document on their own
  "Energy", "Resources", "Mining", "Minerals", "Metals", "Materials", "Limited", "Ltd", "Inc", "Corporation", "Company", "Global", "International",
  "National", "Strategic", "Critical", "Extraction", "Processing", "Lithium", "Copper", "Nickel", "Cobalt", "Rare", "Earth", "Earths", "Gold"]);
const INSTITUTION = /\b((?:[A-Z][a-z]+\s){0,3}(?:Institute|University|Centre|Center|Commission|Parliament|Bank|Agency|Council|Survey|Foundation|Forum|Group|Programme|Program|Office|Ministry))\b/g;

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Words that identify a library document in an answer: author surnames, organisations, acronyms and the opening of its title. */
export function docTokens(title: string): { exact: string[]; loose: string[] } {
  const t = title.replace(/^\s*(Interzona summary \(own words\):|Internal summary\s*-)\s*/i, "").trim();
  // "Creator - Work ..." or "Authors (2026), Work ...": whichever marker comes first.
  let creator = "", work = t;
  const dash = t.indexOf(" - ");
  const yearPos = t.search(/\(\d{4}\b/);
  const yearCite = /^(.+?)\s*\((\d{4})[^)]*\),?\s*(.+)$/.exec(t);
  if (dash > 0 && dash < 160 && (yearPos < 0 || dash < yearPos)) { creator = t.slice(0, dash); work = t.slice(dash + 3); }
  else if (yearCite && yearCite[1].length < 120) { creator = yearCite[1]; work = yearCite[3]; }
  const exact = new Set<string>(); // case-sensitive (acronyms of the author / publisher only, not topic abbreviations)
  const loose = new Set<string>(); // case-insensitive
  for (const a of creator.match(/\b[A-Z]{2,6}\b/g) ?? []) if (!ACRONYM_STOP.has(a)) exact.add(a);
  for (const m of title.matchAll(INSTITUTION)) {
    const inst = m[1].trim();
    if (inst.split(" ").length >= 2) loose.add(inst);
    const first = inst.split(" ")[0];
    if (first.length >= 4 && !NAME_STOP.has(first) && !/^(Institute|University|Centre|Center|European|World|National|International|Global)$/.test(first)) loose.add(first);
  }
  for (const piece of creator.replace(/\([^)]*\)/g, " ").split(/,|&|\band\b/)) {
    for (const w of piece.trim().split(/\s+/)) {
      if (/^[A-Z][a-zà-ÿ'-]{2,}$/.test(w) && !NAME_STOP.has(w)) loose.add(w);
    }
  }
  const head = work.split(/[:(]/)[0].trim().split(/\s+/).slice(0, 3).join(" ");
  if (head.length >= 12) loose.add(head);
  return { exact: [...exact], loose: [...loose] };
}

/** The titles (from `titles`) that the answer text names. */
export function documentsNamed(titles: string[], answer: string): string[] {
  const named: string[] = [];
  for (const title of titles) {
    const { exact, loose } = docTokens(title);
    const hit =
      exact.some((a) => new RegExp(`\\b${escape(a)}\\b`).test(answer)) ||
      loose.some((w) => new RegExp(`(^|[^\\p{L}])${escape(w)}($|[^\\p{L}])`, "iu").test(answer));
    if (hit) named.push(title);
  }
  return named;
}
