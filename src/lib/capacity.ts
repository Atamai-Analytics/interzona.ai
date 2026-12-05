import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { computeGaps, gapStatements, bottlenecks, stageLabel, SCENARIOS, SCENARIO_SHORT, type DemandRow, type SupplyRow } from "@/lib/gaps";

// Server side of the capacity-gaps view (/tools/capacity-gaps) and the capacity_gaps chat tool: loads IEA supply and demand rows, then
// src/lib/gaps.ts does the arithmetic.

export const GAP_CREDITS = ["IEA (2026), Global Critical Minerals Outlook 2026 - supply (base case) and demand scenarios, via the Critical Minerals Data Explorer (CC BY 4.0)"];

let cache: { at: number; supply: SupplyRow[]; demand: DemandRow[] } | null = null;
export async function loadGapData(): Promise<{ supply: SupplyRow[]; demand: DemandRow[] }> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache;
  const supply = (await runReadOnlyQuery(`SELECT mineral, stage, iso3, country, row_kind, year, value::float AS value, unit FROM markets.iea_cm_supply WHERE case_name = 'base case'`, 2000)).rows as unknown as SupplyRow[];
  const demand = (await runReadOnlyQuery(`SELECT mineral, scenario, year, value::float AS value FROM markets.iea_cm_demand WHERE unit = 'kt' AND sector IN ('Total demand', 'Total battery-grade graphite')
    AND mineral IN ('Copper', 'Cobalt', 'Lithium', 'Nickel', 'Battery-grade graphite', 'Magnet rare earth elements')`, 500)).rows as unknown as DemandRow[];
  cache = { at: Date.now(), supply, demand };
  return cache;
}

const SC_ALIAS: Record<string, string> = { steps: SCENARIOS[0], stated: SCENARIOS[0], "stated policies": SCENARIOS[0], current: SCENARIOS[1], "current policies": SCENARIOS[1], cps: SCENARIOS[1], high: SCENARIOS[2], "high demand": SCENARIOS[2] };

export async function capacityGaps(input: Record<string, unknown>): Promise<{ content: string; datasets: Dataset[]; evidence: Evidence[] }> {
  const raw = String(input.scenario ?? "").toLowerCase().replace(/ scenario$/, "").trim();
  const scenario = SC_ALIAS[raw] ?? SCENARIOS.find((s) => s.toLowerCase().startsWith(raw)) ?? SCENARIOS[0];
  const { supply, demand } = await loadGapData();
  let rows = computeGaps(supply, demand, scenario);
  const m = String(input.commodity ?? input.mineral ?? "").toLowerCase().trim();
  if (m) {
    const key = /rare|ree|neodym|magnet/.test(m) ? "ree" : /graph/.test(m) ? "graphite" : m.replace(/s$/, "");
    const sel = rows.filter((r) => r.key.startsWith(key));
    if (!sel.length) return { content: `Capacity gaps cover copper, cobalt, lithium, nickel, battery-grade graphite and magnet rare earths (IEA supply and demand). "${m}" is not one of them; for other minerals use supply_concentration or price_outlook.`, datasets: [], evidence: [] };
    rows = sel;
  }
  const others = SCENARIOS.filter((s) => s !== scenario).map((s) => {
    const r2 = computeGaps(supply, demand, s).filter((r) => rows.some((x) => x.key === r.key));
    return `${SCENARIO_SHORT[s]}: ${r2.map((r) => `${stageLabel(r).toLowerCase()} worst ${r.worstBalancePct}%`).join(", ")}`;
  });
  const dataset: Dataset = {
    id: "capacity-gaps",
    title: `Capacity gaps: IEA anticipated supply vs demand (${SCENARIO_SHORT[scenario]}), balance in % (supply / demand - 1)`,
    columns: ["Mineral and stage", "2025 (%)", "2030 (%)", "2035 (%)", "2040 (%)", "Largest supplier 2025", "Share (%)", "Top 3 share (%)"],
    rows: rows.map((r) => [stageLabel(r), ...[2025, 2030, 2035, 2040].map((y) => r.cells.find((c) => c.year === y)?.balancePct ?? null), r.leader.country, r.leader.sharePct, r.top3Pct]),
  };
  return {
    content: JSON.stringify({
      scenario: SCENARIO_SHORT[scenario],
      statements: gapStatements(rows, scenario),
      bottlenecks: bottlenecks(rows).map((r) => stageLabel(r)),
      rows: rows.map((r) => ({ stage: stageLabel(r), cells: r.cells, leader_2025: r.leader, leader_2040: r.leader2040, top3_share_2025_pct: r.top3Pct, first_deficit_year: r.firstDeficitYear, worst_balance_pct_from_2030: r.worstBalancePct, change_2025_to_2040_points: r.shift2040 })),
      other_scenarios: others,
      page: "/tools/capacity-gaps",
      credits: GAP_CREDITS,
    }),
    datasets: [dataset],
    evidence: GAP_CREDITS.map((c) => ({ kind: "data", label: c, detail: `Supply base case vs ${SCENARIO_SHORT[scenario]} demand` }) as Evidence),
  };
}
