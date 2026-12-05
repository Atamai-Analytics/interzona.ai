import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { encodeScenario } from "@/lib/flowbrief";
import { simulate, describe, DEFAULT_PARAMS, stageName, type Disruption, type FlowNetwork, type FlowParams } from "@/lib/flowsim";

// Server side of the flow simulator: loads the network (markets.flow_nodes / flow_edges, built by
// lithosurfer-work/gold_schema/build_flow_network_ree.py) and runs flowsim for the flow_simulation chat tool.

export const FLOW_CREDITS = [
  "IEA (2026), Global Critical Minerals Outlook 2026 - mining and refining by country, demand by sector (CC BY 4.0)",
  "CEPII BACI (version 202601, HS12) 2022-24, Gaulier and Zignago (2010), Etalab Open Licence 2.0 - trade shares for routing",
  "Magnet-making shares by country: Interzona estimate from industry sources (China about 90%), an assumption",
];
export const FLOW_YEARS = [2025, 2030, 2035, 2040];
const SCEN: Record<number, string> = { 2025: "Base year 2025", 2030: "Stated Policies scenario", 2035: "Stated Policies scenario", 2040: "Stated Policies scenario" };

const cache = new Map<number, FlowNetwork>();
export async function loadFlowNetwork(year = 2025): Promise<FlowNetwork> {
  const y = FLOW_YEARS.includes(year) ? year : 2025;
  if (cache.has(y)) return cache.get(y)!;
  const nodes = (await runReadOnlyQuery(`SELECT stage, node, name, kt::float AS kt, basis, source FROM markets.flow_nodes WHERE network = 'ree_magnet' AND year = ${y}`, 500)).rows;
  const edges = (await runReadOnlyQuery(`SELECT from_stage, from_node, to_stage, to_node, kt::float AS kt, basis, note FROM markets.flow_edges WHERE network = 'ree_magnet' AND year = ${y}`, 2000)).rows;
  const sec = (await runReadOnlyQuery(`SELECT sector, value::float AS v FROM markets.iea_cm_demand WHERE mineral = 'Magnet rare earth elements' AND scenario = '${SCEN[y]}' AND year = ${y} AND sector IN ('Electric vehicles', 'Wind', 'Other uses')`, 10)).rows;
  const tot = sec.reduce((a, r) => a + Number(r.v), 0);
  const net: FlowNetwork = {
    network: "ree_magnet", year: y, unit: "kt magnet rare-earth oxide (Nd, Pr, Dy, Tb)", stages: ["feed", "mine", "refine", "magnet", "use"],
    nodes: nodes as unknown as FlowNetwork["nodes"], edges: edges as unknown as FlowNetwork["edges"],
    sectors: sec.map((r) => ({ sector: String(r.sector), share: tot > 0 ? Number(r.v) / tot : 0 })),
  };
  cache.set(y, net);
  return net;
}

const ALIAS: Record<string, string> = {
  china: "CHN", myanmar: "MMR", burma: "MMR", "united states": "USA", us: "USA", usa: "USA", america: "USA", australia: "AUS", laos: "LAO", malaysia: "MYS", france: "FRA",
  vietnam: "VNM", "viet nam": "VNM", japan: "JPN", eu: "EU", "european union": "EU", europe: "EU", philippines: "PHL", "south korea": "KOR", korea: "KOR", india: "IND", mexico: "MEX", thailand: "THA",
};
const STAGE: Record<string, string> = { mine: "mine", mining: "mine", ore: "mine", refine: "refine", refining: "refine", refined: "refine", separation: "refine", processing: "refine", oxide: "refine", magnet: "magnet", magnets: "magnet", all: "all" };

export async function flowSimulation(input: Record<string, unknown>): Promise<{ content: string; datasets: Dataset[]; evidence?: Evidence[] }> {
  const mineral = String(input.commodity ?? "rare earths").toLowerCase();
  if (!/rare|ree|neodym|praseodym|dyspros|terbium|magnet|ndfeb/.test(mineral))
    return { content: "The flow simulator covers magnet rare earths only so far (Nd, Pr, Dy, Tb: mine, refining, magnets, use). For other minerals use supply_disruption.", datasets: [] };
  const year = Number(input.year) || 2025;
  const net = await loadFlowNetwork(year);
  const raw = String(input.country ?? "").trim();
  const country = ALIAS[raw.toLowerCase()] ?? raw.toUpperCase();
  const stage = STAGE[String(input.stage ?? "magnet").toLowerCase()] ?? "magnet";
  if (!net.nodes.some((n) => n.node === country && (stage === "all" || n.stage === stage))) {
    const at = (s: string) => net.nodes.filter((n) => n.stage === s && n.node !== "OTH").map((n) => n.name).join(", ");
    return { content: `No ${stage === "all" ? "" : stageName(stage) + " "}node for "${raw}" in the rare-earth network. Mining: ${at("mine")}. Refining: ${at("refine")}. Magnets: ${at("magnet")}.`, datasets: [] };
  }
  const exempt = (Array.isArray(input.exempt) ? input.exempt : String(input.exempt ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean).map((s) => ALIAS[s.toLowerCase()] ?? s.toUpperCase());
  const d: Disruption = {
    country, stage, kind: input.kind === "output_cut" ? "output_cut" : "export_cut", pct: Math.max(1, Math.min(100, Number(input.cut_pct) || 100)),
    startDay: 0, durationDays: Number(input.duration_days) > 0 ? Number(input.duration_days) : null, exempt,
  };
  const p: FlowParams = {
    days: Math.max(30, Math.min(730, Number(input.days) || DEFAULT_PARAMS.days)),
    stockDays: { ...DEFAULT_PARAMS.stockDays, ...(Number(input.stock_days) > 0 ? { use: Number(input.stock_days) } : {}) },
    sparePct: input.spare_pct !== undefined && isFinite(Number(input.spare_pct)) ? Math.max(0, Math.min(100, Number(input.spare_pct))) : DEFAULT_PARAMS.sparePct,
    rampDays: DEFAULT_PARAMS.rampDays, lagDays: DEFAULT_PARAMS.lagDays,
  };
  const r = simulate(net, [d], p);
  const statements = describe(net, [d], p, r);
  const dataset: Dataset = {
    id: "flow-sim-regions",
    title: `Rare-earth flow simulation (${net.year} network): shortfall by region`,
    columns: ["Region", "Demand over run (kt)", "Not met (kt)", "Not met (%)", "First short day", "Lowest day (% of normal)"],
    rows: r.regions.map((g) => [g.name, g.demandKt, g.shortfallKt, g.shortfallPct, g.firstShortDay ?? "", g.worstDayPct]),
  };
  return {
    content: JSON.stringify({
      network_year: net.year, unit: net.unit, statements,
      regions: r.regions, stages: r.stages, sectors: r.sectors, withheld_kt: r.withheldKt, spare_used_kt: r.spareUsedKt,
      simulator_page: `/tools/risk/simulator?s=${encodeScenario({ year: net.year, ds: [d], p })}`,
      brief_page: `/tools/risk/simulator/brief?s=${encodeScenario({ year: net.year, ds: [d], p })}`,
      limits: [
        "One basket of magnet rare earths: heavy rare earths (Dy, Tb) are even more concentrated in China and Myanmar than the basket shows.",
        "Magnets inside finished goods (motors, EVs, turbines) are not traced: China's home use includes magnets it exports inside products.",
        "Magnet-making shares by country are an assumption (China about 90%); later horizons assume announced plants outside China.",
        "No prices, no demand response, no government stockpiles; stocks and spare capacity are assumptions the user can change on the simulator page.",
      ],
      credits: FLOW_CREDITS,
    }),
    datasets: [dataset],
    evidence: FLOW_CREDITS.map((c) => ({ kind: "data", label: c, detail: `Rare-earth flow network ${net.year}` }) as Evidence),
  };
}
