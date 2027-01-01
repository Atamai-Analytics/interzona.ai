import { runReadOnlyQuery } from "@/lib/db";
import type { Evidence, ToolOutput } from "@/lib/finance-tools";
import { npvRanking } from "@/lib/npv-ranking";

// project_brief (pilot 14 Dec 2026): one call that returns what the model needs to answer about a mining project from the library -
// the project record, ownership, every study in the library (newest first, with NPV / IRR / capex / price case), the newest resource and
// reserve rows, and the PROJECT NOTES (core.project_notes: study status, cautions, superseded studies, reporting basis, price cases).
// The notes used to be paragraphs in the app note (schema-context.ts); here they travel with the project so the model sees them every time.
// List mode (commodity, no project): one row per project from core.v_project_latest_study, with notes.

const esc = (s: string) => s.replace(/'/g, "''");
const REE = /\b(rare[ -]?earths?|ree|ndpr|neodymium|praseodymium|dysprosium|terbium)\b/i;

// core.commodities names are mostly element symbols, so map common names to symbols first.
const NAMES: Record<string, string[]> = {
  copper: ["Cu"], nickel: ["Ni"], cobalt: ["Co"], lithium: ["Li"], tin: ["Sn"], tungsten: ["W"], zinc: ["Zn"], lead: ["Pb"], silver: ["Ag"],
  gold: ["Au"], antimony: ["Sb"], vanadium: ["V"], manganese: ["Mn", "Manganese Ore"], graphite: ["Graphite", "C"], molybdenum: ["Mo"],
  niobium: ["Nb"], tantalum: ["Ta"], scandium: ["Sc"], titanium: ["Ti"], uranium: ["U"], gallium: ["Ga"], germanium: ["Ge"], indium: ["In"],
  platinum: ["PGE", "Pt"], palladium: ["PGE", "Pd"], pgm: ["PGE"], pgms: ["PGE"], "platinum-group metals": ["PGE"], "platinum group metals": ["PGE"],
  bismuth: ["Bi"], magnesium: ["Mg"], fluorspar: ["F", "Fluorspar"], phosphate: ["P"], potash: ["K"], beryllium: ["Be"], chromium: ["Cr"],
};

async function commodityIds(c: string): Promise<number[]> {
  const syms = NAMES[c.toLowerCase().trim()];
  if (syms && !REE.test(c)) {
    const r = await runReadOnlyQuery(`SELECT commodity_id FROM core.commodities WHERE commodity_symbol IN (${syms.map((x) => `'${esc(x)}'`).join(",")}) OR commodity_name IN (${syms.map((x) => `'${esc(x)}'`).join(",")})`, 50);
    if (r.rows.length) return r.rows.map((x) => Number(x.commodity_id));
  }
  const where = REE.test(c)
    ? `commodity_symbol IN ('REE','LREE','HREE','Nd','Pr','Dy','Tb','NdPr')`
    : `lower(commodity_symbol) = lower('${esc(c)}') OR commodity_name ILIKE '${esc(c)}%'`;
  const r = await runReadOnlyQuery(`SELECT commodity_id FROM core.commodities WHERE ${where}`, 50);
  return r.rows.map((x) => Number(x.commodity_id));
}

function num(v: unknown): string {
  const n = Number(v);
  return Number.isFinite(n) ? String(+n.toPrecision(6)) : "";
}

export async function projectBrief(input: Record<string, unknown>): Promise<ToolOutput> {
  const project = String(input.project ?? "").trim();
  const commodity = String(input.commodity ?? "").trim();
  if (!project && !commodity) return { content: "Give a project name (or project_id), or a commodity for the list of projects with studies." };

  if (!project) {
    const ids = await commodityIds(commodity);
    if (!ids.length) return { content: `No commodity matches '${commodity}'. Use a name or symbol, e.g. tin, Sn, lithium, rare earths.` };
    const idl = ids.join(",");
    const country = String(input.country ?? "").trim();
    const r = await runReadOnlyQuery(
      `SELECT v.* FROM core.v_project_latest_study v JOIN core.projects p USING (project_id)
       WHERE (p.primary_commodity_id IN (${idl})
              OR EXISTS (SELECT 1 FROM core.resource_estimates e WHERE e.occurrence_id = p.occurrence_id AND e.is_active AND e.commodity_id IN (${idl})))
         ${country ? `AND v.country ILIKE '${esc(country)}%'` : ""}
       ORDER BY v.study_date DESC NULLS LAST`, 150);
    const extra = await runReadOnlyQuery(
      `SELECT p.project_id, p.name AS project, p.status, string_agg(upper(n.kind) || ': ' || n.note, ' | ' ORDER BY n.note_id) AS notes
       FROM core.projects p JOIN core.project_notes n ON n.project_id = p.project_id AND n.is_active
       WHERE p.is_active AND p.primary_commodity_id IN (${idl})
         AND NOT EXISTS (SELECT 1 FROM core.v_project_latest_study v WHERE v.project_id = p.project_id)
       GROUP BY 1, 2, 3`, 50);
    return {
      content: JSON.stringify({
        how_to_read: "One row per project with study economics in the library: its LATEST study by document date, newest study first - NOT by value. For 'highest', 'largest' or any ranking by NPV, copy the order in npv_order (already sorted, one list per currency and tax basis). NPV labels carry the tax basis and discount rate (fs_npv_posttax_8pct = post-tax at 8%); keep each project's own currency and price case, never convert or add across currencies, and never mix pre- and post-tax NPVs without saying so. 'notes' are project notes - quote every one that bears on the answer. Older studies may also be in the library (studies_in_library); call project_brief with the project for all of them.",
        commodity, npv_order: npvRanking(r.rows), projects: r.rows,
        projects_without_study_economics_but_with_notes: extra.rows,
      }),
      evidence: [{ kind: "data", label: "Project studies in the library (core.v_project_latest_study)", detail: `${r.rows.length} projects, ${commodity}` }],
    };
  }

  const byId = /^\d+$/.test(project);
  // two projects can share a name (McArthur River is both a uranium and a zinc-lead mine): a commodity given with the project decides
  const wanted = commodity ? (await commodityIds(commodity)).filter(Number.isFinite) : [];
  const cand = await runReadOnlyQuery(
    `SELECT p.project_id, p.name, co.name AS company, p.status, (SELECT cm.commodity_symbol FROM core.commodities cm WHERE cm.commodity_id = p.primary_commodity_id) AS commodity,
            (SELECT count(*) FROM core.project_notes n WHERE n.project_id = p.project_id AND n.is_active)
            + (SELECT count(*) FROM docs.documents d WHERE d.project_id = p.project_id AND d.is_active) AS weight
     FROM core.projects p LEFT JOIN core.companies co ON co.company_id = p.company_id
     WHERE p.is_active AND ${byId ? `p.project_id = ${Number(project)}` : `(p.name ILIKE '%${esc(project)}%' OR p.description ILIKE '%${esc(project)}%')`}
     ORDER BY (p.name ILIKE '%${esc(project)}%') DESC, ${wanted.length ? `(coalesce(p.primary_commodity_id, 0) IN (${wanted.join(",")})) DESC, ` : ""}weight DESC, p.project_id LIMIT 8`, 8);
  if (!cand.rows.length) return { content: `No project matches '${project}'. Try a shorter name (e.g. 'Oropesa', 'Bear Lodge'), or search_documents.` };
  const top = cand.rows[0];
  const pid = Number(top.project_id);
  const others = cand.rows.slice(1).filter((x) => Number(x.weight) > 0).map((x) => `${x.name} (project ${x.project_id}, ${x.commodity ?? "commodity not recorded"}, ${x.company ?? "company not recorded"})`);

  const [prj, own, notes, studies, docs, res, gov] = await Promise.all([
    runReadOnlyQuery(`SELECT p.project_id, p.name, co.name AS company, p.status, cm.commodity_symbol AS primary_commodity, j.name AS country, p.occurrence_id, p.description
                      FROM core.projects p LEFT JOIN core.companies co ON co.company_id = p.company_id
                      LEFT JOIN core.commodities cm ON cm.commodity_id = p.primary_commodity_id LEFT JOIN core.jurisdictions j ON j.jurisdiction_id = p.jurisdiction_id
                      WHERE p.project_id = ${pid}`, 1),
    runReadOnlyQuery(`SELECT owner_name, share_pct, as_of_year FROM core.project_ownership WHERE project_id = ${pid} AND is_active ORDER BY share_pct DESC NULLS LAST`, 20),
    runReadOnlyQuery(`SELECT kind, note, source_document_id FROM core.project_notes WHERE project_id = ${pid} AND is_active ORDER BY note_id`, 30),
    runReadOnlyQuery(`SELECT d.document_id, d.title, d.publication_date,
                             string_agg(f.fact_type || ' ' || f.fact_value_numeric || ' ' || coalesce(f.fact_value_unit,''), '; ' ORDER BY f.fact_type)
                               FILTER (WHERE f.fact_type ~ '^fs_(npv|irr|initial_capex|price_assumption|payback|mine_life|annual_production|aisc|c1_cost)') AS key_figures,
                             left(string_agg(f.fact_type || ': ' || f.fact_value_text, ' || ' ORDER BY f.fact_type)
                               FILTER (WHERE f.fact_type ~ '^fs_(npv|irr|initial_capex|price_assumption|annual_production|mine_life)'), 2400) AS basis_text
                      FROM docs.extracted_facts f JOIN docs.documents d ON d.document_id = f.document_id AND d.is_active
                      WHERE f.project_id = ${pid} AND f.fact_type LIKE 'fs\\_%'
                      GROUP BY 1, 2, 3 ORDER BY d.publication_date DESC NULLS LAST`, 20),
    runReadOnlyQuery(`SELECT document_id, title, publication_date, nullif(source_url,'') AS source_url FROM docs.documents
                      WHERE project_id = ${pid} AND is_active ORDER BY publication_date DESC NULLS LAST`, 20),
    runReadOnlyQuery(`WITH r AS (SELECT e.*, cm.commodity_symbol, o.name AS occurrence, dense_rank() OVER (PARTITION BY e.occurrence_id ORDER BY e.effective_date DESC NULLS LAST) AS rk
                                 FROM core.resource_estimates e JOIN core.occurrences o ON o.occurrence_id = e.occurrence_id
                                 LEFT JOIN core.commodities cm ON cm.commodity_id = e.commodity_id
                                 WHERE e.is_active AND (e.occurrence_id = (SELECT occurrence_id FROM core.projects WHERE project_id = ${pid})
                                       OR e.source_document_id IN (SELECT document_id FROM docs.documents WHERE project_id = ${pid}))),
                      k AS (SELECT r.*, bool_or(rk = 1) OVER (PARTITION BY occurrence_id, source_document_id) AS same_statement FROM r)
                      SELECT occurrence, commodity_symbol, classification, effective_date, tonnage, tonnage_unit, grade, grade_unit, contained_metal, contained_metal_unit,
                             reporting_standard, source_document_id, left(comments, 220) AS comment
                      FROM k WHERE rk = 1 OR (same_statement AND source_document_id IS NOT NULL) ORDER BY occurrence, commodity_symbol, classification`, 60),
    runReadOnlyQuery(`SELECT project_name, company_as_published, stage, project_type, resource, new_capacity, capacity_unit, cost_aud_m, start_as_published, match_type
                      FROM core.au_major_projects WHERE is_active AND (project_id = ${pid} OR ${pid} = ANY(other_project_ids)) ORDER BY row_no`, 10),
  ]);
  const p = prj.rows[0] ?? {};
  const evidence: Evidence[] = docs.rows.slice(0, 6).map((d) => ({ kind: "document", title: String(d.title), url: d.source_url ? String(d.source_url) : undefined }));
  return {
    content: JSON.stringify({
      how_to_read: "Give the project's status in the record's own terms (PRODUCER = producing, DEVELOPMENT, EXPLORATION, CARE_AND_MAINTENANCE = on care and maintenance). PROJECT NOTES come first: state every note that bears on the question (no current study, superseded study, basis, price case) in the answer. Studies are newest first - quote the newest unless asked for history, with its date, currency, tax basis and discount rate (in the fact label) and price case; basis_text is the extractor's note on each figure (base case, real or nominal, geared or ungeared, sunk capital, page) - carry its qualifiers into the answer. Resource rows are the newest statement per occurrence (a report's reserves and resources can have different dates); reserves are part of, not additional to, resources unless the comment says otherwise. Read the documents (search_documents) for anything not here.",
      project: p,
      project_notes: notes.rows.length ? notes.rows : "NONE STORED for this project. Any warnings - study status, discount rate, tax and cash-flow basis, units, superseded studies - are in the reference notes for its commodity (documents topic; get_reference_notes if not loaded): read and apply them before answering.",
      ownership: own.rows,
      studies_newest_first: studies.rows.map((s) => ({ ...s, key_figures: String(s.key_figures ?? "").replace(/(\d+\.\d{6,})/g, (m) => num(m)) })),
      newest_resource_rows: res.rows, documents: docs.rows,
      ...(gov.rows.length ? { australian_government_list_2026: { source: "Department of Industry, Science and Resources, Resources and Energy Major Projects 2026 (CC BY 4.0), data as at 31 October 2026; cost_aud_m is A$ million, null = not given; not checked against company reports. Give the stage and start from here with that date, and keep its cost apart from the study's.", rows: gov.rows } } : {}),
      ...(others.length ? { other_matching_projects: others } : {}),
    }),
    evidence,
  };
}

// Notes for the projects behind a set of library documents - added to search_documents / read_document results so a warning travels with the text.
export async function notesForDocuments(docIds: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  const ids = [...new Set(docIds.filter((x) => Number.isFinite(x)))];
  if (!ids.length) return out;
  const r = await runReadOnlyQuery(
    `SELECT d.document_id, p.name, string_agg(upper(n.kind) || ': ' || n.note, ' | ' ORDER BY n.note_id) AS notes
     FROM docs.documents d JOIN core.project_notes n ON n.project_id = d.project_id AND n.is_active JOIN core.projects p ON p.project_id = d.project_id
     WHERE d.document_id IN (${ids.join(",")}) GROUP BY 1, 2`, 100);
  for (const x of r.rows) out.set(Number(x.document_id), `Project notes for ${x.name}: ${x.notes}`);
  return out;
}
