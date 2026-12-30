// The distinctive part of a company name, for finding USGS facility rows that name a sister or parent company ("Nyrstar Australia" -> "Nyrstar",
// which finds "Nyrstar N.V." and "Nyrstar Belgium N.V."). A shared name is a lead, not proof of a link, so callers must say so.
const FORMS = /(?<![\p{L}\p{N}])(limited|ltd|plc|incorporated|inc|corporation|corp|company|co|n\.?\s?v|s\.?a|a\.?g|a\.?s|asa|ab|oyj|oy|gmbh|ltda|llc|lp|pty|pjsc|jsc|s\.?p\.?a|s\.?r\.?l|b\.?v|group|holdings?|international|global|australia|canada|usa|europe|brasil|finland|the)(?![\p{L}\p{N}])\.?/giu;
// One-word remainders that are ordinary words: "Canada Nickel" must not match "Nickel Asia".
const COMMON = new Set(["nickel", "metals", "metal", "carbon", "graphite", "lithium", "copper", "cobalt", "silver", "zinc", "tungsten", "uranium", "vanadium", "titanium", "titan", "antimony", "manganese",
  "minerals", "mineral", "mining", "mines", "resources", "energy", "battery", "materials", "chemicals", "steel", "alloys", "magnets", "american", "african", "european", "northern", "southern", "western", "eastern",
  "central", "pacific", "atlantic", "national", "general", "united", "first", "critical", "strategic", "rare", "freeport", "liberty", "phoenix", "summit", "pioneer", "frontier", "horizon"]);

export function companyBrand(name: string): string | null {
  const b = name.replace(/\(.*?\)/g, " ").replace(FORMS, " ").replace(/[.,&]+/g, " ").replace(/\s+/g, " ").trim();
  return b.length < 5 || COMMON.has(b.toLowerCase()) ? null : b;
}
/** The name without its closing legal form, so "Vedanta Ltd" and "Vedanta Limited" compare equal. Unlike companyBrand it keeps every other word. */
export const withoutLegalForm = (name: string): string => {
  const s = name.replace(/\s+/g, " ").trim();
  return s.replace(/(?:,?\s+(?:limited|ltd|plc|incorporated|inc|corporation|corp|company|co|llc|l\.?p|n\.?v|b\.?v|s\.?a|a\.?g|a\.?s|asa|ab|oyj?|gmbh|pty|pjsc|jsc|tbk|\(pty\.?\))\.?)+$/i, "") || s;
};
/** Postgres regular expression (for ~*) matching owner names that start with the brand as whole words. */
export const brandPattern = (brand: string) => `^(the )?${brand.replace(/[^\p{L}\p{N} ]/gu, (c) => `\\${c}`)}(?![[:alnum:]])`;

// Everyday country names -> the names used in core.jurisdictions and core.occurrences.
const DRC = "Congo, Democratic Republic of the";
const COUNTRY: Record<string, string> = {
  us: "United States", usa: "United States", "u.s.": "United States", america: "United States", "united states of america": "United States", uk: "United Kingdom", britain: "United Kingdom", "great britain": "United Kingdom",
  drc: DRC, "dr congo": DRC, "democratic republic of the congo": DRC, "democratic republic of congo": DRC, "republic of the congo": "Congo", "republic of congo": "Congo",
  "south korea": "Korea, Republic of", korea: "Korea, Republic of", "north korea": "Korea, Democratic People's Republic of", russia: "Russian Federation", vietnam: "Viet Nam", laos: "Lao People's Democratic Republic",
  "türkiye": "Turkey", turkiye: "Turkey", syria: "Syrian Arab Republic", "czech republic": "Czechia", "ivory coast": "Côte d'Ivoire", macedonia: "North Macedonia", swaziland: "Eswatini", burma: "Myanmar", "cape verde": "Cabo Verde",
};
export const countryName = (s: string) => { const k = s.trim().replace(/^the /i, ""); return COUNTRY[k.toLowerCase()] ?? k; };
/** One or more countries in a filter ("Sweden and Finland"); the whole text is kept too, for names such as Trinidad and Tobago. */
export function countryNames(s: string): string[] {
  const whole = countryName(s);
  if (!whole) return [];
  if (Object.values(COUNTRY).includes(whole)) return [whole];
  return [...new Set([whole, ...s.split(/,|;|\/|&|\band\b/i).map(countryName)].filter(Boolean))];
}
