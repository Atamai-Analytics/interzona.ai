import { runReadOnlyQuery } from "@/lib/db";
import { buildProjects, CURRENCIES, type Excluded, type Fx, type LensProject, type RawStudy } from "@/lib/projectlens";

// Server side of the project lens (/tools/projects, /api/project-lens): each project's latest study from core.v_project_latest_study (the view behind the
// chat's project answers), its country (walking up from a province), and BIS monthly average exchange rates.

export const PROJECT_CREDITS = [
  "Project economics: the technical reports and company announcements named on each row",
  "Exchange rates: Bank for International Settlements, US dollar exchange rates (WS_XRU), BIS Data Portal",
];

const SQL = `SELECT v.project_id, v.project, v.company, v.status, v.primary_commodity AS commodity, v.study_date::text AS study_date, v.npv_posttax, v.npv_pretax,
    v.npv_tax_basis_unlabelled AS npv_unlabelled, v.irr_posttax, v.initial_capex, v.price_case, v.notes, d.title, d.document_type AS doc_type, d.source_url,
    (WITH RECURSIVE up AS (
       SELECT j.jurisdiction_id, j.parent_jurisdiction_id, j.name, j.level FROM core.jurisdictions j WHERE j.jurisdiction_id = p.jurisdiction_id
       UNION ALL SELECT j.jurisdiction_id, j.parent_jurisdiction_id, j.name, j.level FROM up JOIN core.jurisdictions j ON j.jurisdiction_id = up.parent_jurisdiction_id)
     SELECT name FROM up WHERE level = 'COUNTRY' LIMIT 1) AS country,
    (SELECT x.fact_value_text FROM docs.extracted_facts x WHERE x.document_id = v.study_document_id AND x.fact_type = split_part(v.npv_posttax, ':', 1)
       AND x.fact_value_numeric::text = substring(v.npv_posttax from ': (-?[0-9.]+)') LIMIT 1) AS npv_detail,
    (SELECT x.fact_value_numeric || ' ' || x.fact_value_unit FROM docs.extracted_facts x WHERE x.document_id = v.study_document_id AND x.fact_type = 'fs_total_capex'
       AND x.fact_value_numeric IS NOT NULL ORDER BY x.extracted_fact_id LIMIT 1) AS total_capex
  FROM core.v_project_latest_study v JOIN core.projects p USING (project_id) LEFT JOIN docs.documents d ON d.document_id = v.study_document_id
  WHERE v.status IN ('DEVELOPMENT', 'EXPLORATION') ORDER BY v.project_id`;
const FX_SQL = `SELECT currency, to_char(period_start, 'YYYY-MM') AS month, rate_per_usd::float AS rate FROM markets.fx_rates
  WHERE frequency = 'monthly' AND collection = 'average' AND period_start >= '2010-01-01' AND rate_per_usd > 0 AND currency IN (${CURRENCIES.map((c) => `'${c}'`).join(",")}) ORDER BY currency, period_start`;

export type ProjectLensData = { projects: LensProject[]; excluded: Excluded[]; credits: string[] };
let cache: { at: number; data: ProjectLensData } | null = null;
export async function loadProjectLens(): Promise<ProjectLensData> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.data;
  const [s, f] = await Promise.all([runReadOnlyQuery(SQL, 2000), runReadOnlyQuery(FX_SQL, 5000)]);
  const fx: Fx = {};
  for (const r of f.rows as { currency: string; month: string; rate: number }[]) (fx[r.currency.trim()] ??= []).push({ month: r.month, rate: r.rate });
  const data = { ...buildProjects(s.rows as unknown as RawStudy[], fx), credits: PROJECT_CREDITS };
  cache = { at: Date.now(), data };
  return data;
}
