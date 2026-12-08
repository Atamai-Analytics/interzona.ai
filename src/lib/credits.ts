import { getPool } from "@/lib/db";

// Public "Data sources and credits" page (/credits). Reads core.data_sources (active, loaded sources only; held sources have is_active = false) and shows each
// source's publisher, dataset, attribution text and licence. The licence column in the table holds internal notes (evidence, dates, fees), so the page shows a
// short public licence label worked out here instead.

export type CreditRow = {
  source: string;
  publisher: string;
  dataset: string;
  attribution: string;
  licence: string;
  licenceUrl: string | null;
  group: CreditGroup;
};

export const GROUPS = [
  "Geological surveys and government agencies",
  "International organisations",
  "Research datasets",
  "Licensed data",
  "Compiled by Interzona",
] as const;
export type CreditGroup = (typeof GROUPS)[number];

/** Short public licence label from the internal licence note. */
export function publicLicence(source: string, raw: string): string {
  const s = source.toUpperCase();
  if (s === "IAEA_UDEPO_2018") return "© IAEA 2018, reproduced with the permission of the IAEA";
  if (s === "STRATELLAR_CONTROLS") return "Commercial data licence from Stratellar LLC";
  if (s === "ONTARIO_OMI" || s === "ONTARIO_OMI_RESOURCES") return "© King's Printer for Ontario, 2026. Reproduced with permission (licence C/N 0275/26/A)";
  if (s.startsWith("INTERZONA_") || s.startsWith("LIBRARY_DOC_") || s === "COMPANY_FUNDING_ANNOUNCEMENTS")
    return "Facts compiled by Interzona; each record cites its public source";
  const r = raw ?? "";
  const rules: [RegExp, string][] = [
    [/CC BY 3\.0 AU/i, "CC BY 3.0 AU"],
    [/NLOD/i, "Norwegian Licence for Open Government Data (NLOD) 2.0"],
    [/CC BY 4\.0|Attribution 4\.0/i, "CC BY 4.0"],
    [/CC0|CCZero|public domain dedication/i, "CC0 1.0 (public domain)"],
    [/public domain|U\.S\. Government work/i, "Public domain (U.S. Government work)"],
    [/Open Government Licence - Canada/i, "Open Government Licence – Canada"],
    [/Open Government Licence - Yukon/i, "Open Government Licence – Yukon"],
    [/UK Open Government Licence/i, "UK Open Government Licence v3.0"],
    [/Etalab/i, "Etalab Open Licence 2.0"],
    [/Saskatchewan Standard Unrestricted/i, "Government of Saskatchewan Standard Unrestricted Use Data Licence v2.0"],
    [/IGME generic user licence/i, "IGME generic user licence (free reuse with credit)"],
    [/^MIT$/i, "MIT licence"],
    [/OECD Terms/i, "OECD Terms and Conditions (reuse with credit)"],
    [/BIS Data Portal/i, "BIS Data Portal terms (reuse with citation)"],
    [/WGS Disclaimers|Free to use for commercial/i, "Free reuse with citation (Washington Geological Survey)"],
    [/facts only/i, "Facts only; no text or tables reproduced"],
  ];
  for (const [re, label] of rules) if (re.test(r)) return label;
  return r.split(/[;(]/)[0].trim();
}

function groupOf(source: string, publisher: string): CreditGroup {
  const s = source.toUpperCase();
  if (s === "STRATELLAR_CONTROLS" || s === "IAEA_UDEPO_2018" || s.startsWith("ONTARIO_OMI")) return "Licensed data";
  if (s.startsWith("INTERZONA_") || s.startsWith("LIBRARY_DOC_") || s === "COMPANY_FUNDING_ANNOUNCEMENTS") return "Compiled by Interzona";
  if (/^U\.S\. Geological Survey/i.test(publisher)) return "Geological surveys and government agencies";
  if (/IEA|OECD|World Bank|EITI|Bank for International Settlements|International Seabed|European Commission|EGDI|EMODnet|GEMAS|EuroGeoSurveys|Joint Research/i.test(publisher) || /^(IEA_|OECD_|WORLD_BANK|EITI|BIS_|ISA_|JRC_|EU_|EUROPE_|EMODNET)/.test(s))
    return "International organisations";
  if (/^(ICMM_|GLOBAL_|SDSG_|JASANSKY|TANG_WERNER|XU_|CEPII|CRM_ATLAS|GERMANY_GFZ|WRI_|GEONAMES)/.test(s)) return "Research datasets";
  return "Geological surveys and government agencies";
}

export async function loadCredits(): Promise<CreditRow[]> {
  const { rows } = await getPool().query(
    `SELECT source_system, publisher, dataset_name, attribution_text, licence, licence_url
       FROM core.data_sources
      WHERE is_loaded AND is_active
      ORDER BY publisher, dataset_name`,
  );
  return rows.map((r) => ({
    source: r.source_system,
    publisher: r.publisher,
    // Internal table names (e.g. "(core.company_funding_rounds; ...)") are not for the public page.
    dataset: String(r.dataset_name).replace(/\s*\([^()]*\bcore\.[a-z_]+[^()]*\)/g, "").trim(),
    attribution: r.attribution_text,
    licence: publicLicence(r.source_system, r.licence),
    licenceUrl: r.licence_url,
    group: groupOf(r.source_system, r.publisher),
  }));
}

/** Services the platform itself uses, which carry their own credits. */
export const PLATFORM_CREDITS: { name: string; credit: string; url: string }[] = [
  {
    name: "Base map tiles",
    credit: "© Stadia Maps, © Stamen Design, © OpenMapTiles, © OpenStreetMap contributors (map data under the Open Database Licence)",
    url: "https://www.openstreetmap.org/copyright",
  },
];
