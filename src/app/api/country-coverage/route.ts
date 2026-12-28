import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";

export const dynamic = "force-dynamic";

// World coverage map (/tools/coverage): per-country counts from core.country_coverage, which the data script
// gold_schema/build_country_coverage.py rebuilds after data loads (signed-in visitors only, via the middleware).
// Not /api/coverage: that one serves the intro headline figures.
// ?companies=<ADM0_A3> lists the critical-mineral mining and exploration companies of one country (core.country_companies,
// built by gold_schema/build_country_companies.py).
export async function GET(req: Request) {
  try {
    const a3 = new URL(req.url).searchParams.get("companies");
    if (a3 !== null) {
      if (!/^[A-Z0-9]{3}$/.test(a3)) return NextResponse.json({ error: "Unknown country." }, { status: 400 });
      const list = await getPool().query(
        `SELECT company_name AS name, is_mining AS mining, is_exploration AS exploration, minerals
           FROM core.country_companies WHERE adm0_a3 = $1 ORDER BY lower(company_name)`, [a3]);
      return NextResponse.json({ companies: list.rows }, { headers: { "Cache-Control": "private, max-age=600" } });
    }
    const { rows } = await getPool().query(
      `SELECT adm0_a3 AS a3, name, samples::float8 AS samples, analyses::float8 AS analyses, occurrences::float8 AS occurrences,
              deposits::float8 AS deposits, drill_holes::float8 AS drill_holes, documents::float8 AS documents,
              companies::float8 AS companies, mining_companies::float8 AS mining_companies, exploration_companies::float8 AS exploration_companies, sample_sources, updated_at
         FROM core.country_coverage
        WHERE samples + analyses + occurrences + drill_holes + documents + companies > 0
        ORDER BY samples DESC`
    );
    // A company working in several countries is counted once in the world total.
    const t = await getPool().query(`SELECT count(DISTINCT company_key)::float8 AS n FROM core.country_companies`);
    return NextResponse.json({ rows, companiesTotal: t.rows[0].n }, { headers: { "Cache-Control": "private, max-age=600" } });
  } catch (e) {
    console.error("[country-coverage] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The database is not available right now." }, { status: 503 });
  }
}
