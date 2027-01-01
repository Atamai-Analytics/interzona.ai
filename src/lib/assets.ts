import { getPool } from "@/lib/db";
import { peerGroupMembers, type Evidence, type ToolOutput } from "@/lib/finance-tools";
import type { MapData, MapPoint } from "@/lib/types";
import { countSentence } from "@/lib/asset-counts";
import { brandPattern, companyBrand, countryNames, withoutLegalForm } from "@/lib/companybrand";

// A company's mines, plants and projects with the company's interest in each, and a map of those that have a position. A position comes
// from the project's own site-level geom, else the linked catalogue occurrence, else the project's town- or city-level geom
// (core.projects.location_precision says how exact it is and location_source where it came from); the rest are listed without one and counted.

const COMMODITY_NAME: Record<string, string> = {
  Cu: "Copper", U: "Uranium", Li: "Lithium", REE: "Rare earths", Au: "Gold", Zn: "Zinc", Ni: "Nickel", Fe: "Iron ore", Al: "Aluminium", Pb: "Lead",
  PGE: "Platinum group metals", Co: "Cobalt", Mn: "Manganese", Ag: "Silver", "Heavy Mineral Sand": "Heavy mineral sands", Coal: "Coal", Bauxite: "Bauxite",
};
const STATUS_WORD: Record<string, string> = { PRODUCER: "Producing", PAST_PRODUCER: "Past producing", CARE_AND_MAINTENANCE: "Care and maintenance", DEVELOPMENT: "Development", EXPLORATION: "Exploration" };
const ASSET_WORD: Record<string, string> = { MINE: "Mine", MILL: "Mill", PROCESSING: "Processing plant", REFINERY: "Refinery", PROJECT: "Project", MAGNET: "Magnet plant", RECYCLING: "Recycling plant", SUBSTITUTION: "Substitution project" };
const word = (m: Record<string, string>, v: unknown) => (v === null || v === undefined || v === "" ? null : m[String(v)] ?? String(v));
const ACC_WORD: Record<string, string> = { TOWN_CENTROID: "position is the nearest town", AREA_CENTROID: "position is the centre of an area", COUNTY_CENTROID: "position is the centre of a county", REGIONAL: "position is approximate (regional scale)" };
// Where an asset record (and its stake) came from: the Austrade Prospectus, the EU CRMA strategic-project list, NRCan's Canadian project lists, or the company's own reports.
const RECORD_CREDITS = {
  prospectus: "Austrade, Australian Critical Minerals Prospectus (October 2026), CC BY 4.0; company-supplied, not verified by Austrade",
  crma: "European Commission, Critical Raw Materials Act strategic projects (selection decisions and factsheets)",
  company: "Company reports (annual reports, filings and presentations)",
  au_list: "Australian Government, Resources and Energy Major Projects 2026 (Department of Industry, Science and Resources, CC BY 4.0; data as at 31 October 2026)",
  nrcan: "Natural Resources Canada, critical minerals projects list and Major Projects Inventory (Open Government Licence - Canada)",
} as const;
const recordKind = (r: Record<string, unknown>): keyof typeof RECORD_CREDITS => (r.source_type === "Prospectus" ? "prospectus" : r.is_crma ? "crma" : r.is_nrcan ? "nrcan" : r.is_au_list ? "au_list" : "company");
const PRECISION_WORD: Record<string, string> = { SITE: "site position", TOWN: "approximate: the town or suburb named for the site, not the plant itself", CITY: "approximate: only the city is published" };
// Publisher credits for project positions, keyed on the start of core.projects.location_source.
const POSITION_CREDITS: [string, string][] = [
  ["Geoscience Australia, Australian Critical Minerals Map", "Geoscience Australia, Australian Critical Minerals Map 2025 (CC BY 4.0)"],
  ["Geoscience Australia, Composite Gazetteer", "Geoscience Australia, Composite Gazetteer of Australia (CC BY 4.0)"],
  ["Australian Bureau of Statistics", "Australian Bureau of Statistics, ASGS 2021 Suburbs and Localities (CC BY 4.0)"],
  ["Department of Industry, Science and Resources", "Department of Industry, Science and Resources, Resources and Energy Major Projects 2026 (CC BY 4.0)"],
  ["NRCan", "Natural Resources Canada (Open Government Licence - Canada)"],
];

const NAMED_CAP = 30; // sites listed under a similar company name; the total is always given

/** opts.sameNameOnly leaves out USGS sites under a similar company name (used by the memo, which states holdings). */
export async function companyAssets(input: Record<string, unknown>, opts: { sameNameOnly?: boolean } = {}): Promise<ToolOutput> {
  let names = Array.isArray(input.companies) ? (input.companies as unknown[]).map(String) : typeof input.company === "string" ? [input.company] : [];
  if (names.length === 0 && typeof input.peer_group === "string" && input.peer_group.trim()) {
    const g = await peerGroupMembers(input.peer_group);
    if (!g.matched) return { content: JSON.stringify({ found: false, note: "No peer group with that name.", available_peer_groups: g.available }) };
    names = g.names;
  }
  if (names.length === 0) throw new Error("Name at least one company or a peer group.");
  const commodity = typeof input.commodity === "string" ? input.commodity.trim() : "";
  const countries = typeof input.country === "string" ? countryNames(input.country) : [];
  const country = countries.join(", ");
  // A company needs asset records, not financial statements (Greenland Mines, Amaroq, ETM and 80 Mile have projects but no statements).
  const ids: number[] = [];
  let unresolved: string[] = [];
  const brands = new Map<string, string>(); // distinctive name -> the company it was derived from
  for (const raw of names.slice(0, 6)) {
    const n = raw.trim();
    if (!n) continue;
    const find = async (q: string, limit: number) => (await getPool().query(
      `SELECT c.company_id, COALESCE(c.short_name, c.name) AS label, c.name, c.short_name FROM core.companies c
       -- k = the company itself or a direct subsidiary: an owner that only holds assets through a subsidiary (Eldorado Gold: Hellas Gold, Foran) must be found too
       WHERE EXISTS (SELECT 1 FROM core.companies k WHERE (k.company_id = c.company_id OR (k.parent_company_id = c.company_id AND k.is_active))
              AND (EXISTS (SELECT 1 FROM core.projects p WHERE p.company_id = k.company_id AND p.is_active)
                   OR EXISTS (SELECT 1 FROM core.occurrence_ownership w WHERE w.company_id = k.company_id AND w.is_active)))
         AND (upper(c.ticker) = upper($1) OR c.short_name ILIKE $2 OR c.name ILIKE $2)
       -- COALESCE: a company without a ticker or short name otherwise sorts first ("Glencore" gave Glencore Canada until 24 Dec 2026)
       ORDER BY COALESCE(upper(c.ticker) = upper($1), false) DESC, COALESCE(lower(c.short_name) = lower($1), false) DESC, (lower(c.name) = lower($1)) DESC,
                (c.name ILIKE $3) DESC, c.company_id LIMIT $4`,
      [q, `%${q}%`, `${q}%`, limit]
    )).rows as { company_id: number; label: string; name: string; short_name: string | null }[];
    // "Vedanta Ltd" is stored as "Vedanta Limited": try once more without the legal form, and accept only a company whose own name is then the same.
    const bare = withoutLegalForm(n), same = (x: string | null) => !!x && withoutLegalForm(x).toLowerCase() === bare.toLowerCase();
    let hit: Awaited<ReturnType<typeof find>>[number] | undefined = (await find(n, 1))[0];
    if (!hit && bare !== n) {
      const near = await find(bare, 50);
      hit = near.find((x) => same(x.name)) ?? near.find((x) => same(x.short_name)); // the full name first: a unit can carry its parent's short name
    }
    if (hit) ids.push(hit.company_id);
    else unresolved.push(n);
    const label = String(hit?.label ?? n), brand = companyBrand(n) ?? companyBrand(label); // what the user typed first, a ticker via the company's name
    if (brand && !brands.has(brand)) brands.set(brand, label);
  }
  if (ids.length === 0 && (opts.sameNameOnly || brands.size === 0)) return { content: JSON.stringify({ found: false, not_found: unresolved, note: "No asset records are loaded for that company (ownership and assets have been loaded for only some companies)." }) };

  // Subsidiaries with a record of their own (core.companies.parent_company_id, 26 Dec 2026) count for the parent: "Imerys" must find the Emili
  // project of Imerys Ceramics France, and "Trafigura" the Nyrstar smelters. root = the company asked for, unit = the subsidiary (null = itself).
  const fam = (
    await getPool().query(
      `WITH RECURSIVE f AS (
         SELECT company_id AS root, company_id, 0 AS depth, NULL::text AS unit FROM core.companies WHERE company_id = ANY($1::int[])
         UNION ALL SELECT f.root, c.company_id, f.depth + 1, c.name FROM f JOIN core.companies c ON c.parent_company_id = f.company_id AND c.is_active WHERE f.depth < 4)
       SELECT root, company_id, depth, unit FROM f`,
      [ids]
    )
  ).rows as { root: number; company_id: number; depth: number; unit: string | null }[];
  const famIds = [...new Set(fam.map((f) => f.company_id))];
  // A company with an owner of its own (Vedanta Limited: Vedanta Resources) must not stand for the whole group: its sisters' assets (Konkola in Zambia) are not in this list.
  const group = (
    await getPool().query(
      `SELECT COALESCE(c.short_name, c.name) AS company, p.name AS owner, array_remove(array_agg(s.name ORDER BY s.name), NULL) AS sister_companies
       FROM core.companies c JOIN core.companies p ON p.company_id = c.parent_company_id AND p.is_active
       LEFT JOIN core.companies s ON s.parent_company_id = p.company_id AND s.is_active AND s.company_id <> c.company_id
       WHERE c.company_id = ANY($1::int[]) GROUP BY c.company_id, 1, 2`,
      [ids]
    )
  ).rows as { company: string; owner: string; sister_companies: string[] }[];
  const groupFields = group.length ? { owner_and_sister_companies: group } : {};
  const groupNote = "owner_and_sister_companies: the company asked for is itself more than 50% owned by this owner, whose other companies are listed; their assets are NOT included here. Name the owner in a line. If the question may mean the whole group, or this list is empty for the country or mineral asked about, call this tool again with the owner's name before answering, and never say that the group has nothing there.";
  const subsidiaries = [...new Set(fam.filter((f) => f.depth > 0 && f.unit).map((f) => String(f.unit)))].sort();
  const famArgs = [fam.map((f) => f.root), fam.map((f) => f.company_id), fam.map((f) => f.depth), fam.map((f) => f.unit)];
  const FAM = `unnest($1::int[], $3::int[], $4::int[], $5::text[]) AS fam(root, company_id, depth, unit)`;
  const where = countries.map((x) => x.toLowerCase());
  const rows = (
    await getPool().query(
      `SELECT COALESCE(c.short_name, c.name) AS company, fam.unit, p.project_id, p.name, p.asset_type, p.status, cm.commodity_name AS commodity, j.name AS country,
              po.share_pct::float8 AS share, po.as_of_year, o.name AS occ_name, o.lat, o.lon, o.position_accuracy,
              ST_Y(p.geom) AS p_lat, ST_X(p.geom) AS p_lon, p.location_precision, p.location_source,
              d.title AS source_title, d.document_type AS source_type, p.source_page, (p.created_by LIKE 'migration_eu_crma%') AS is_crma, (p.created_by LIKE 'migration_nrcan%') AS is_nrcan, (p.created_by LIKE 'claude_au_major_projects%') AS is_au_list
       FROM core.projects p
       LEFT JOIN docs.documents d ON d.document_id = p.source_document_id
       JOIN ${FAM} ON fam.company_id = p.company_id
       JOIN core.companies c ON c.company_id = fam.root
       LEFT JOIN core.commodities cm ON cm.commodity_id = p.primary_commodity_id
       LEFT JOIN core.jurisdictions j ON j.jurisdiction_id = p.jurisdiction_id
       LEFT JOIN core.jurisdictions pj ON pj.jurisdiction_id = j.parent_jurisdiction_id
       LEFT JOIN core.project_ownership po ON po.project_id = p.project_id AND po.company_id = p.company_id AND po.is_active
       LEFT JOIN core.occurrences o ON o.occurrence_id = p.occurrence_id AND o.is_active AND o.position_accuracy IS DISTINCT FROM 'UNRELIABLE'
       WHERE p.is_active AND (cardinality($2::text[]) = 0 OR lower(j.name) = ANY($2) OR lower(pj.name) = ANY($2)) ${commodity ? "AND (cm.commodity_name ILIKE $6 OR p.name ILIKE $6 OR p.description ILIKE $6)" : ""}
       ORDER BY company, po.share_pct DESC NULLS LAST, p.name`,
      [famArgs[0], where, famArgs[1], famArgs[2], famArgs[3], ...(commodity ? [`%${commodity.replace(/[%_]/g, "")}%`] : [])]
    )
  ).rows;
  // Second record source: USGS facility compilations that name the company itself as operator or owner (core.occurrence_ownership.company_id,
  // linked on the parent's name 27 Nov 2026; on 25 Dec 2026 also units carrying the company's name, link_basis 'subsidiary'). These are mines, plants and smelters as published for the data year shown, not the company's own list.
  const usgs = (
    await getPool().query(
      `SELECT DISTINCT ON (fam.root, o.occurrence_id) COALESCE(c.short_name, c.name) AS company, o.occurrence_id, o.name, o.status, o.country_name AS country,
              o.lat, o.lon, o.position_accuracy, w.ownership_role, w.share_pct::float8 AS share, w.as_of_year, w.source_system,
              CASE WHEN w.link_basis = 'subsidiary' OR fam.depth > 0 THEN w.owner_name END AS held_through, w.link_note,
              (SELECT string_agg(DISTINCT fc.commodity_name, ', ') FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id) AS commodities,
              (SELECT string_agg(DISTINCT fc.facility_stage, ', ') FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id) AS stages
       FROM core.occurrence_ownership w JOIN core.occurrences o ON o.occurrence_id = w.occurrence_id AND o.is_active
       JOIN ${FAM} ON fam.company_id = w.company_id
       JOIN core.companies c ON c.company_id = fam.root
       WHERE w.is_active AND (cardinality($2::text[]) = 0 OR lower(o.country_name) = ANY($2))
         AND NOT EXISTS (SELECT 1 FROM core.projects p WHERE p.occurrence_id = o.occurrence_id AND p.company_id = ANY($3::int[]) AND p.is_active)
         ${commodity ? "AND (o.commodities::text ILIKE $6 OR EXISTS (SELECT 1 FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id AND fc.commodity_name ILIKE $6))" : ""}
       ORDER BY fam.root, o.occurrence_id, fam.depth, w.as_of_year DESC NULLS LAST, (w.link_basis = 'subsidiary') IS TRUE, w.share_pct DESC NULLS LAST`,
      [famArgs[0], where, famArgs[1], famArgs[2], famArgs[3], ...(commodity ? [`%${commodity.replace(/[%_]/g, "")}%`] : [])]
    )
  ).rows;
  // Third: USGS rows under a similar name that are not linked to any company record (24 Dec 2026: "Nyrstar Australia" missed the Hobart and
  // Port Pirie smelters, which USGS lists under "Nyrstar N.V."). Kept apart from the assets and counts, because a shared name does not prove a link.
  const named = opts.sameNameOnly ? [] : (
    await Promise.all([...brands].map(async ([brand, label]) => (
      await getPool().query(
        `SELECT DISTINCT ON (o.occurrence_id) o.occurrence_id, o.name, o.status, o.country_name AS country, o.lat, o.lon, o.position_accuracy,
                w.owner_name, w.ownership_role, w.share_pct::float8 AS share, w.as_of_year, w.source_system, w.link_note,
                (SELECT string_agg(DISTINCT fc.commodity_name, ', ') FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id) AS commodities,
                (SELECT string_agg(DISTINCT fc.facility_stage, ', ') FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id) AS stages
         FROM core.occurrence_ownership w JOIN core.occurrences o ON o.occurrence_id = w.occurrence_id AND o.is_active
         WHERE w.is_active AND w.company_id IS NULL AND w.owner_name ~* $1 AND (cardinality($2::text[]) = 0 OR lower(o.country_name) = ANY($2))
           AND NOT EXISTS (SELECT 1 FROM core.projects p WHERE p.occurrence_id = o.occurrence_id AND p.company_id = ANY($3::int[]) AND p.is_active)
           AND NOT EXISTS (SELECT 1 FROM core.occurrence_ownership x WHERE x.occurrence_id = o.occurrence_id AND x.company_id = ANY($3::int[]) AND x.is_active)
           ${commodity ? "AND (o.commodities::text ILIKE $4 OR EXISTS (SELECT 1 FROM core.facility_capacity fc WHERE fc.occurrence_id = o.occurrence_id AND fc.commodity_name ILIKE $4))" : ""}
         ORDER BY o.occurrence_id, w.as_of_year DESC NULLS LAST, w.link_note IS NULL`,
        [brandPattern(brand), where, famIds, ...(commodity ? [`%${commodity.replace(/[%_]/g, "")}%`] : [])]
      )
    ).rows.map((r) => ({ ...r, brand, label }) as Record<string, unknown>)))
  ).flat().sort((a, b) => Number(b.as_of_year ?? 0) - Number(a.as_of_year ?? 0) || String(a.name).localeCompare(String(b.name)));
  // Other company records with the same distinctive name (Glencore Canada beside Glencore plc), so the answer can offer them.
  const sisters = opts.sameNameOnly || brands.size === 0 ? [] : (
    await getPool().query(
      `SELECT c.name, count(*)::int AS assets FROM core.companies c JOIN core.projects p ON p.company_id = c.company_id AND p.is_active
       WHERE c.name ~* ANY($1::text[]) AND NOT c.company_id = ANY($2::int[]) GROUP BY c.name ORDER BY 2 DESC, 1 LIMIT 8`,
      [[...brands.keys()].map(brandPattern), famIds]
    )
  ).rows as { name: string; assets: number }[];
  const namedLabels = new Set(named.map((n) => n.label));
  unresolved = unresolved.filter((n) => !namedLabels.has(n));
  if (rows.length === 0 && usgs.length === 0 && named.length === 0) return { content: JSON.stringify({ found: false, not_found: unresolved, ...groupFields, ...(group.length ? { group_note: groupNote } : {}), note: country || commodity ? `Nothing is recorded for that company with this filter (${[country, commodity].filter(Boolean).join(", ")}). It may have records elsewhere: try without the filter.` : "No asset records are loaded for that company (ownership has been loaded for only some companies)." }) };

  // Every recorded owner of these projects (the company's own stake and its partners), so ownership questions see the whole picture.
  const owners = new Map<number, { owner: string; share_pct: number | null }[]>();
  const ownerRows = (
    await getPool().query(
      `SELECT project_id, owner_name, share_pct::float8 AS share FROM core.project_ownership WHERE project_id = ANY($1) AND is_active ORDER BY share_pct DESC NULLS LAST, owner_name`,
      [rows.map((r) => r.project_id)]
    )
  ).rows;
  for (const o of ownerRows) owners.set(o.project_id, [...(owners.get(o.project_id) ?? []), { owner: String(o.owner_name), share_pct: o.share }]);

  const points: MapPoint[] = [];
  const unplaced: string[] = [];
  const credits = new Set<string>();
  const recordKinds = new Set<keyof typeof RECORD_CREDITS>();
  let fromCatalogue = 0, fromProject = 0, approximate = 0;
  const assets = rows.map((r) => {
    // A project's own site-level position (e.g. Geoscience Australia's current mine point) wins over a linked catalogue entry, which
    // can be kilometres off; a town- or city-level one is used only when there is no catalogue entry.
    const hasOwn = typeof r.p_lat === "number" && typeof r.p_lon === "number";
    const onCatalogue = !(hasOwn && r.location_precision === "SITE") && typeof r.lat === "number" && typeof r.lon === "number";
    const onProject = !onCatalogue && hasOwn;
    const placed = onCatalogue || onProject;
    const status = word(STATUS_WORD, r.status);
    const kind = word(ASSET_WORD, r.asset_type);
    const com = word(COMMODITY_NAME, r.commodity);
    if (placed) {
      const src = String(r.location_source ?? "");
      if (onCatalogue) fromCatalogue++;
      else {
        fromProject++;
        if (r.location_precision === "TOWN" || r.location_precision === "CITY") approximate++;
      }
      const credit = onProject ? POSITION_CREDITS.find(([prefix]) => src.startsWith(prefix))?.[1] : undefined;
      if (credit) credits.add(credit);
      const position = onCatalogue
        ? `Position from catalogue entry "${r.occ_name}"${r.position_accuracy ? `; ${ACC_WORD[String(r.position_accuracy)] ?? "approximate position"}` : ""}`
        : `Position: ${PRECISION_WORD[String(r.location_precision)] ?? "approximate position"}${credit ? ` (${credit})` : ""}`;
      const lines = [
        [kind, status].filter(Boolean).join(", "),
        r.unit ? `Held through ${r.unit}` : "",
        r.share !== null ? `${r.unit ?? r.company} interest: ${r.share}%${r.as_of_year ? ` (${r.as_of_year})` : ""}` : "",
        (owners.get(r.project_id) ?? []).filter((x) => x.owner.toLowerCase() !== String(r.company).toLowerCase() && !String(r.company).toLowerCase().includes(x.owner.toLowerCase())).length
          ? `Other owners: ${(owners.get(r.project_id) ?? []).filter((x) => !x.owner.toLowerCase().includes(String(r.company).toLowerCase())).slice(0, 4).map((x) => `${x.owner}${x.share_pct !== null ? ` ${x.share_pct}%` : ""}`).join(", ")}`
          : "",
        r.country ? String(r.country) : "",
        position,
      ].filter(Boolean);
      points.push({ lat: onCatalogue ? r.lat : r.p_lat, lon: onCatalogue ? r.lon : r.p_lon, label: r.name, group: names.length > 1 || ids.length > 1 ? String(r.company) : com ?? "Asset", detail: lines.join("\n") });
    } else unplaced.push(`${r.name}${r.company && ids.length > 1 ? ` (${r.company})` : ""}`);
    recordKinds.add(recordKind(r));
    return {
      company: r.company, asset: r.name, type: kind, status, commodity: com, country: r.country, interest_pct: r.unit ? null : r.share, interest_as_of: r.as_of_year,
      ...(r.unit ? { held_through: r.unit, share_of_that_unit_pct: r.share } : {}),
      record_source: r.source_title ? `${r.source_title}${r.source_page ? `, p. ${r.source_page}` : ""}` : RECORD_CREDITS[recordKind(r)],
      all_recorded_owners: owners.get(r.project_id) ?? [], has_position: placed,
      position_precision: onCatalogue ? "catalogue entry" : onProject ? String(r.location_precision ?? "").toLowerCase() || null : null,
      // The place the point stands for (mine, deposit or town), so the answer can name it: from the catalogue entry, or the feature named in location_source.
      position_place: onCatalogue ? r.occ_name : onProject ? ([...String(r.location_source ?? "").matchAll(/:\s([^:(;]+?)\s\(/g)].pop()?.[1] ?? null) : null,
    };
  });

  // USGS-listed sites naming the company itself as operator or owner (second record source).
  const USGS_SRC: Record<string, string> = {
    USGS_MYB2024: "USGS 2024 Minerals Yearbook facility table", USGS_AFRICA_GIS: "USGS Africa mineral-industry compilation", USGS_CHINA_GIS: "USGS China mineral-industry compilation",
    USGS_SWASIA_GIS: "USGS Southwest Asia compilation", USGS_INDOPAC_GIS: "USGS Indo-Pacific compilation", USGS_LAC_GIS: "USGS Latin America and Caribbean compilation",
    USGS_US_FACILITIES: "USGS US facilities compilation", COMPANY_IVANHOE_2026: "Ivanhoe Mines (company pages, 2026)",
    COMPANY_SALES_2026: "company announcements of the sale (added 26 Dec 2026)",
  };
  let usgsPlaced = 0;
  for (const u of usgs) {
    const src = USGS_SRC[String(u.source_system)] ?? String(u.source_system);
    const role = u.ownership_role === "OPERATOR" ? "operator" : "owner";
    const placed = typeof u.lat === "number" && typeof u.lon === "number" && u.position_accuracy !== "UNRELIABLE";
    if (placed) {
      usgsPlaced++;
      points.push({ lat: u.lat, lon: u.lon, label: u.name, group: names.length > 1 || ids.length > 1 ? String(u.company) : "USGS-listed site",
        detail: [[u.stages, word(STATUS_WORD, u.status)].filter(Boolean).join(", "), `${u.held_through ? `${u.company}, through ${u.held_through}` : u.company} as ${role}${u.share !== null ? ` ${u.share}%` : ""}${u.as_of_year ? ` (${u.as_of_year} data)` : ""}`,
          u.commodities ? String(u.commodities) : "", u.country ? String(u.country) : "", `Source: ${src}; position from the catalogue entry, may be approximate`].filter(Boolean).join("\n") });
    } else unplaced.push(`${u.name}${ids.length > 1 ? ` (${u.company})` : ""}`);
    assets.push({
      company: u.company, asset: u.name, type: u.stages ?? null, status: word(STATUS_WORD, u.status), commodity: u.commodities ?? null, country: u.country,
      // A unit's share is not the company's own share of the site (ArcelorMittal holds about 60% of the Indian unit), so it is kept apart.
      interest_pct: u.held_through ? null : u.share, interest_as_of: u.as_of_year,
      ...(u.held_through ? { held_through: u.held_through, share_of_that_unit_pct: u.share } : {}), ...(u.link_note ? { since_then: u.link_note } : {}), record_source: `${src}${u.as_of_year ? ` (${u.as_of_year} data)` : ""}`,
      all_recorded_owners: [{ owner: `${u.held_through ?? u.company} (${role})`, share_pct: u.share }], has_position: placed,
      position_precision: placed ? "catalogue entry" : null, position_place: placed ? u.name : null,
    } as (typeof assets)[number]);
  }

  const placeable = (n: Record<string, unknown>) => typeof n.lat === "number" && typeof n.lon === "number" && n.position_accuracy !== "UNRELIABLE";
  const assetPoints = points.length;
  const shown = named.slice(0, NAMED_CAP);
  const namedSites = shown.map((n) => {
    const src = USGS_SRC[String(n.source_system)] ?? String(n.source_system), role = n.ownership_role === "OPERATOR" ? "operator" : "owner";
    if (placeable(n)) points.push({ lat: n.lat as number, lon: n.lon as number, label: String(n.name), group: "Similar company name (USGS list)",
      detail: [[n.stages, word(STATUS_WORD, n.status)].filter(Boolean).join(", "), `${role === "operator" ? "Operator" : "Owner"} as listed: ${n.owner_name}${n.as_of_year ? ` (${n.as_of_year} data)` : ""}`, n.commodities ? String(n.commodities) : "", n.country ? String(n.country) : "",
        `Source: ${src}; ${ACC_WORD[String(n.position_accuracy)] ?? "position from the catalogue entry, may be approximate"}`].filter(Boolean).join("\n") });
    return { site: n.name, named_in_source: n.owner_name, role, share_pct: n.share, type: n.stages ?? null, status: word(STATUS_WORD, n.status), commodity: n.commodities ?? null, country: n.country,
      record_source: `${src}${n.as_of_year ? ` (${n.as_of_year} data)` : ""}`, ...(n.link_note ? { our_note: n.link_note } : {}), has_position: placeable(n), position_note: ACC_WORD[String(n.position_accuracy)] ?? null };
  });

  const map: MapData | null =
    points.length >= 2
      ? {
          id: "map-" + Date.now() + "-" + Math.floor(Math.random() * 1e4),
          title: `${ids.length > 1 ? "Company" : String((rows[0] ?? usgs[0])?.company ?? named[0].brand)} assets with a known position`,
          note: (
            (fromCatalogue ? `${fromCatalogue} position${fromCatalogue === 1 ? "" : "s"} come from the matching catalogue entry and may differ from the actual site by kilometres to tens of kilometres. ` : "") +
            (fromProject ? `${fromProject} come${fromProject === 1 ? "s" : ""} from published mine, deposit and place-name data${approximate ? `; ${approximate === 1 ? "1 of these marks" : `${approximate} of these mark`} only the town or city named for the site, not the plant itself` : ""}. ` : "") +
            (usgsPlaced ? `${usgsPlaced} USGS-listed site${usgsPlaced === 1 ? "" : "s"} placed at the catalogue position, which can be approximate. ` : "") +
            (unplaced.length ? `${unplaced.length} of ${assets.length} assets are not shown because no position could be matched with confidence. ` : "") +
            (points.length > assetPoints ? `${points.length - assetPoints} site${points.length - assetPoints === 1 ? "" : "s"} listed by USGS under a similar company name; the link to the company is not confirmed in our records.` : "")
          ).trim(),
          points,
        }
      : null;
  const evidence: Evidence[] = [
    ...(["company", "prospectus", "crma", "nrcan"] as const).filter((k) => recordKinds.has(k)).map((k) => ({ kind: "data", label: RECORD_CREDITS[k], detail: "asset and ownership records" }) as Evidence),
    ...(fromCatalogue ? [{ kind: "data", label: "Mineral occurrence catalogue (positions)", detail: `${fromCatalogue} positions` } as Evidence] : []),
    ...[...credits].map((label) => ({ kind: "data", label, detail: "asset positions" }) as Evidence),
    ...(usgs.length || named.length ? [{ kind: "data", label: "U.S. Geological Survey, Minerals Yearbook facility tables and regional mineral-industry compilations (public domain)", detail: `${usgs.length + shown.length} sites naming the company${named.length ? " or a similar company name" : ""} as operator or owner` } as Evidence] : []),
  ];
  // Counts worked out here so the answer does not have to tally a long list itself (20 Nov 2026: a Rio Tinto answer listed Robe Valley and
  // West Angelas on one line, counted 36 instead of 37 annual-report assets and then invented a 12th "other" asset to make 48).
  const bySource = new Map<string, { assets: number; with_stated_interest: number; with_position: number }>();
  for (const a of assets) {
    const key = String(a.record_source).replace(/, p\. .*$/, "");
    const s = bySource.get(key) ?? { assets: 0, with_stated_interest: 0, with_position: 0 };
    s.assets++;
    if (a.interest_pct !== null && a.interest_pct !== undefined) s.with_stated_interest++;
    if (a.has_position) s.with_position++;
    bySource.set(key, s);
  }
  const withInterest = assets.filter((a) => a.interest_pct !== null && a.interest_pct !== undefined).length;
  // Totals per KIND of record (4 Dec 2026: a Rio Tinto answer added up the many per-year USGS source groups as 43 instead of 44, so 51 + 43 != 95).
  const usgsPlacedOrNot = { sites: usgs.length, with_position: usgsPlaced, without_position: usgs.length - usgsPlaced };
  const counts = {
    ...(assets.length ? { summary_sentence: countSentence({ company: rows.length, companyPlaced: assetPoints - usgsPlaced, usgs: usgs.length, usgsPlaced, markers: points.length }) } : {}),
    total_assets: assets.length,
    // Only when both kinds are present (a company-records-only total nudged a Nyrstar answer into 'nothing else is recorded').
    ...(usgs.length ? { by_kind: {
      company_asset_records: { assets: rows.length, with_position: assetPoints - usgsPlaced, without_position: rows.length - (assetPoints - usgsPlaced) },
      usgs_listed_sites: usgsPlacedOrNot,
    } } : {}),
    with_position: assetPoints,
    without_position: unplaced.length,
    with_stated_interest: withInterest,
    without_stated_interest: assets.length - withInterest,
    by_record_source: [...bySource.entries()].sort((a, b) => b[1].assets - a[1].assets).map(([record_source, s]) => ({ record_source, ...s })),
  };
  return {
    content: JSON.stringify({
      counts,
      assets,
      ...(country ? { country_filter: country } : {}),
      ...(named.length ? { sites_under_similar_name: { total: named.length, listed: shown.length, sites: namedSites } } : {}),
      ...(sisters.length ? { other_company_records_with_similar_name: sisters } : {}),
      ...groupFields,
      assets_without_position: unplaced,
      not_found: unresolved,
      caveats: [
        "Totals: take how many assets there are, how many are placed and how many are not from counts.summary_sentence and give ALL of its asset numbers near the start of the answer, including how many are company asset records and how many are USGS-listed sites when it names both (you may reword the sentence, never the numbers, and never mix the marker count with the asset count). For other totals (per source, with / without a stated interest) quote the numbers in counts; do not recount the list. When counts.by_kind is present, quote its split between company asset records and USGS-listed sites exactly (never add up the by_record_source groups yourself); keep any finer per-source breakdown equal to counts.by_record_source.",
        "Each asset's record_source names the document it comes from (a company report, the Austrade Prospectus, the Australian Government major projects list or the EU CRMA strategic-project list); cite that, not \"the annual report\", when saying what is or is not stated. Interests are the company's share as recorded there for the year shown; a blank interest means the share is not stated in the data.",
        ...(usgs.some((u) => u.held_through) || rows.some((r) => r.unit) ? ["held_through means the source names a subsidiary or controlled unit (that name), not the company itself: say the site is held through it. share_of_that_unit_pct is the unit's share of the site, not the company's; the company's own share is not stated, so never give the unit's figure as the company's."] : []),
        ...(subsidiaries.length ? [`Recorded subsidiaries, each more than 50% owned by the company asked for: ${subsidiaries.join("; ")}. Where an asset is held through one of these, name it and call it a subsidiary; the exact share the parent holds in it is not recorded here.`] : []),
        ...(group.length ? [groupNote] : []),
        ...(usgs.some((u) => u.link_note) ? ["since_then is our own note on what has changed or what is uncertain since the data year (a corrected share, a closure or a review): always give it with that site."] : []),
        ...(named.some((n) => n.link_note) ? ["our_note says why a site under a similar name is not linked (sold, control lost, a different company): state it for that site, and never present a sold site or a different company's site as belonging to the company asked about."] : []),
        "Describe only the assets listed here; do not add other sites or owners from general knowledge. Never name a site you expected but do not see here. If the list looks short, say only that it may not be complete.",
        ...(named.length ? [
          "sites_under_similar_name lists sites where USGS names an operator or owner with a similar name (named_in_source), such as a parent or sister company. ALWAYS include them in the answer when the user asks what the company owns or for a map (all of them if there are ten or fewer, otherwise the total and the main ones), in their own group after the assets, with the name as USGS gives it, the source and the data year. Say our records do not confirm the link to the company asked about. They are not in counts. A site can be the same place as one of the assets.",
        ] : []),
        ...(sisters.length ? ["other_company_records_with_similar_name are separate company records (for example a national subsidiary) with their own assets, not listed here. Mention them in a line, or call this tool again with that exact name if the question covers them."] : []),
        ...(usgs.length ? [
          "Two kinds of record: company asset records (projects, from company reports, the Austrade Prospectus, the CRMA list, NRCan or the Australian Government major projects list) and USGS-listed sites whose record_source starts with 'USGS' - mines, plants and smelters where a USGS facility table or regional compilation names this company, or a unit carrying its name (held_through), as operator or owner, as published for the data year shown (often 2012-2024, so ownership and status may have changed since). Always give the data year, for each site or once for a group that shares it (a column or a heading such as 'South Africa, 2018 data'). Present them separately and say which is which; do not call USGS sites the company's own list. A site run by a joint venture or by a subsidiary with a different name is not linked, so the USGS list is not complete.",
        ] : named.length ? [] : ["These are the company asset records only. The USGS facility lists (facility_list tool) can name further plants, mines or smelters with this company as an owner, so say 'in the asset records', not 'the only assets in our records' or 'nothing else is recorded'."]),
        "Never close with 'nothing else is recorded' or 'our records show nothing else': other tables and documents were not searched here. Say 'in the asset records and USGS lists' instead.",
        ...(recordKinds.has("company") ? ["Assets from an annual report are the principal operations it names, not every minor property or legal entity; say so in a few words when listing what a company owns."] : []),
        "Only assets with a catalogue entry or a recorded position can be placed on a map; many processing plants, smelters and in-situ uranium operations have neither. Say how many assets could not be placed.",
        ...(approximate ? [`${approximate} mapped asset(s) are placed only at the town or city named for the site (position_precision "town" or "city"); say so if their exact location matters.`] : []),
        "The data list assets and stakes but not output or size, so do not call an asset the biggest or most important without another source.",
        map ? "A map of the placed assets is shown to the user automatically; do not describe how to draw it or list coordinates." : "No map is shown (fewer than two assets have a position).",
      ],
    }),
    evidence,
    maps: map ? [map] : [],
  };
}
