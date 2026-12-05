// Capacity gaps: IEA anticipated supply (operating + announced projects, base case) against IEA demand scenarios, by mineral, stage and year,
// with how concentrated each stage is. Pure code (no database) so the page, the chat tool (capacity_gaps) and node tests share it; the rows
// come from markets.iea_cm_supply / iea_cm_demand via src/lib/capacity.ts. Every number and sentence is computed here from IEA figures.

export type SupplyRow = { mineral: string; stage: string; iso3: string | null; country: string; row_kind: string; year: number; value: number; unit: string };
export type DemandRow = { mineral: string; scenario: string; year: number; value: number };

export const SCENARIOS = ["Stated Policies scenario", "Current Policies scenario", "High Demand Scenario"] as const;
export type ScenarioName = (typeof SCENARIOS)[number];
export const SCENARIO_SHORT: Record<string, string> = { "Stated Policies scenario": "Stated Policies (STEPS)", "Current Policies scenario": "Current Policies", "High Demand Scenario": "High Demand" };
export const YEARS = [2025, 2030, 2035, 2040];

// Which supply stage is compared with which demand series. Natural graphite mining is left out: total graphite demand includes synthetic
// graphite, which the IEA supply table does not cover.
export const PAIRS: { key: string; label: string; supplyMineral: string; stage: string; demandMineral: string; note?: string }[] = [
  { key: "copper-mining", label: "Copper", supplyMineral: "Copper", stage: "Mining", demandMineral: "Copper", note: "Copper demand is partly met by scrap (secondary supply), which this mine figure does not include, so the mining gap overstates the need for new mines." },
  { key: "copper-refining", label: "Copper", supplyMineral: "Copper", stage: "Refining", demandMineral: "Copper" },
  { key: "cobalt-mining", label: "Cobalt", supplyMineral: "Cobalt", stage: "Mining", demandMineral: "Cobalt" },
  { key: "cobalt-refining", label: "Cobalt", supplyMineral: "Cobalt", stage: "Refining", demandMineral: "Cobalt" },
  { key: "lithium-mining", label: "Lithium", supplyMineral: "Lithium", stage: "Mining", demandMineral: "Lithium" },
  { key: "lithium-refining", label: "Lithium", supplyMineral: "Lithium", stage: "Refining", demandMineral: "Lithium" },
  { key: "nickel-mining", label: "Nickel", supplyMineral: "Nickel", stage: "Mining", demandMineral: "Nickel" },
  { key: "nickel-refining", label: "Nickel", supplyMineral: "Nickel", stage: "Refining", demandMineral: "Nickel" },
  { key: "graphite-battery", label: "Graphite (battery grade)", supplyMineral: "Graphite", stage: "Battery grade", demandMineral: "Battery-grade graphite" },
  { key: "ree-mining", label: "Magnet rare earths", supplyMineral: "Magnet rare earth elements", stage: "Mining", demandMineral: "Magnet rare earth elements" },
  { key: "ree-refining", label: "Magnet rare earths", supplyMineral: "Magnet rare earth elements", stage: "Refining", demandMineral: "Magnet rare earth elements" },
];

export type GapCell = { year: number; supply: number; demand: number; balancePct: number; gapKt: number }; // balance: supply / demand - 1, in %
export type GapRow = {
  key: string; label: string; stage: string; note?: string;
  cells: GapCell[];
  leader: { country: string; sharePct: number }; leader2040: { country: string; sharePct: number };
  top3Pct: number | null; top3Pct2040: number | null;
  firstDeficitYear: number | null; // first year from 2030 on with supply 5% or more below demand
  worstBalancePct: number; // worst balance from 2030 on
  shift2040: number | null; // change in the balance from 2025 to 2040, percentage points
  flags: string[];
};
export const stageLabel = (r: { label: string; stage: string }) => (r.stage === "Battery grade" ? r.label : `${r.label} ${r.stage.toLowerCase()}`);

const r1 = (x: number) => Math.round(x * 10) / 10;
const DEFICIT = -5; // % below which a balance counts as a deficit (IEA figures carry more noise than that)
const CONCENTRATED = 60; // % share of the largest country that counts as concentrated

function demandAt(d: DemandRow[], mineral: string, scenario: string, year: number): number | null {
  const sc = year === 2025 ? "Base year 2025" : scenario;
  const r = d.find((x) => x.mineral === mineral && x.scenario === sc && x.year === year);
  return r ? r.value : null;
}

function leaderOf(s: SupplyRow[], mineral: string, stage: string, year: number) {
  const rows = s.filter((x) => x.mineral === mineral && x.stage === stage && x.year === year && x.row_kind === "country" && x.unit === "kt");
  const total = s.find((x) => x.mineral === mineral && x.stage === stage && x.year === year && x.row_kind === "total" && x.unit === "kt")?.value ?? rows.reduce((a, x) => a + x.value, 0);
  const top = [...rows].sort((a, b) => b.value - a.value)[0];
  const t3 = s.find((x) => x.mineral === mineral && x.stage === stage && x.year === year && x.row_kind === "top3_share");
  return { leader: { country: top?.country ?? "", sharePct: total > 0 && top ? r1((100 * top.value) / total) : 0 }, top3: t3 ? r1(t3.value <= 1 ? 100 * t3.value : t3.value) : null };
}

export function computeGaps(supply: SupplyRow[], demand: DemandRow[], scenario: string): GapRow[] {
  const out: GapRow[] = [];
  for (const p of PAIRS) {
    const cells: GapCell[] = [];
    for (const y of YEARS) {
      const s = supply.find((x) => x.mineral === p.supplyMineral && x.stage === p.stage && x.year === y && x.row_kind === "total" && x.unit === "kt");
      const d = demandAt(demand, p.demandMineral, scenario, y);
      if (!s || d === null || d <= 0) continue;
      cells.push({ year: y, supply: r1(s.value), demand: r1(d), balancePct: r1((100 * s.value) / d - 100), gapKt: r1(s.value - d) });
    }
    if (!cells.length) continue;
    const a = leaderOf(supply, p.supplyMineral, p.stage, 2025);
    const b = leaderOf(supply, p.supplyMineral, p.stage, 2040);
    const future = cells.filter((c) => c.year > 2025);
    const def = future.find((c) => c.balancePct <= DEFICIT);
    const worst = future.length ? Math.min(...future.map((c) => c.balancePct)) : cells[0].balancePct;
    const c25 = cells.find((c) => c.year === 2025), c40 = cells.find((c) => c.year === 2040);
    const flags: string[] = [];
    if (def) flags.push(`short by ${def.year}`);
    if (c25 && c25.balancePct <= DEFICIT) flags.push("below demand in 2025 data");
    if (a.leader.sharePct >= CONCENTRATED) flags.push(`${a.leader.country} ${Math.round(a.leader.sharePct)}%`);
    if (b.leader.sharePct >= CONCENTRATED && b.leader.country !== a.leader.country) flags.push(`${b.leader.country} ${Math.round(b.leader.sharePct)}% in 2040`);
    out.push({ key: p.key, label: p.label, stage: p.stage, note: p.note, cells, leader: a.leader, leader2040: b.leader, top3Pct: a.top3, top3Pct2040: b.top3, firstDeficitYear: def ? def.year : null, worstBalancePct: worst, shift2040: c25 && c40 ? r1(c40.balancePct - c25.balancePct) : null, flags });
  }
  return out;
}

/** A bottleneck: a stage that falls short of demand AND is dominated by one country, or is very short on its own. */
export function bottlenecks(rows: GapRow[]): GapRow[] {
  return rows
    .filter((r) => r.firstDeficitYear !== null && (r.leader.sharePct >= CONCENTRATED || r.leader2040.sharePct >= CONCENTRATED || r.worstBalancePct <= -20))
    .sort((a, b) => a.worstBalancePct - b.worstBalancePct);
}

const kt = (x: number) => (Math.abs(x) >= 1000 ? `${(x / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mt` : `${Math.round(x).toLocaleString("en-US")} kt`);

export function gapStatements(rows: GapRow[], scenario: string): string[] {
  const sc = SCENARIO_SHORT[scenario] ?? scenario;
  const out: string[] = [];
  const bn = bottlenecks(rows);
  if (bn.length) out.push(`Bottlenecks under ${sc} (short of demand after 2025 and either dominated by one country or 20% or more short): ${bn.map((r) => `${stageLabel(r).toLowerCase()} (${r.worstBalancePct}% at worst${r.leader.sharePct >= CONCENTRATED ? `, ${r.leader.country} ${Math.round(r.leader.sharePct)}% of supply` : ""})`).join("; ")}.`);
  for (const r of [...rows].sort((a, b) => a.worstBalancePct - b.worstBalancePct)) {
    if (r.firstDeficitYear === null) continue;
    const w = r.cells.filter((c) => c.year > 2025).reduce((a, c) => (c.balancePct < a.balancePct ? c : a));
    const c25 = r.cells.find((c) => c.year === 2025);
    out.push(`${stageLabel(r)}: anticipated supply ${kt(w.supply)} against demand ${kt(w.demand)} in ${w.year}, a shortfall of ${kt(-w.gapKt)} (${w.balancePct}%)${r.firstDeficitYear !== w.year ? `; short from ${r.firstDeficitYear}` : ""}${c25 && c25.balancePct <= DEFICIT ? ` (already ${c25.balancePct}% in the 2025 data, a gap that recycling, stocks and unreported output fill today, so the change of ${r.shift2040} points to 2040 is the clearer signal)` : ""}.`);
  }
  // where refiners are planned to outgrow mine supply, the mine gap binds first
  for (const m of [...new Set(rows.map((r) => r.label))]) {
    const mine = rows.find((r) => r.label === m && r.stage === "Mining"), ref = rows.find((r) => r.label === m && r.stage === "Refining");
    if (!mine || !ref) continue;
    const yrs = mine.cells.filter((c) => c.year > 2025 && (ref.cells.find((x) => x.year === c.year)?.supply ?? 0) > c.supply * 1.1 && c.balancePct <= DEFICIT).map((c) => c.year);
    if (yrs.length) out.push(`${m}: planned refining outgrows mine supply (${yrs.map((y) => `${y}: refining ${kt(ref.cells.find((x) => x.year === y)!.supply)} vs mining ${kt(mine.cells.find((x) => x.year === y)!.supply)}`).join("; ")}), so refiners would be short of feed unless recycling or stocks fill it: the mine gap is the one that binds.`);
  }
  const ok = rows.filter((r) => r.firstDeficitYear === null).map((r) => stageLabel(r).toLowerCase());
  if (ok.length) out.push(`No deficit to 2040 under ${sc}: ${ok.join(", ")}.`);
  const notes = [...new Set(rows.filter((r) => r.note && r.firstDeficitYear !== null).map((r) => r.note!))];
  out.push(...notes);
  out.push("Supply is IEA's base case: operating mines and plants plus announced projects judged likely to proceed. A gap is the room left for new projects, recycling or demand change, not a forecast shortage; demand and supply would adjust through prices.");
  return out;
}
