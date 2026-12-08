import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { encodeScenario } from "@/lib/flowbrief";
import { simulate, describe, DEFAULT_PARAMS, stageName, type Disruption, type FlowNetwork, type FlowParams } from "@/lib/flowsim";
import { runMonteCarlo, encodeMc, MC_PRESETS, DEFAULT_UNC, type McEvent, type Range } from "@/lib/flowmc";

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

/** flow_monte_carlo chat tool: the flow simulator run many times with events that happen with an assumed chance and drawn sizes/timings. */
export async function flowMonteCarlo(input: Record<string, unknown>): Promise<{ content: string; datasets: Dataset[]; evidence?: Evidence[] }> {
  const mineral = String(input.commodity ?? "rare earths").toLowerCase();
  if (!/rare|ree|neodym|praseodym|dyspros|terbium|magnet|ndfeb/.test(mineral))
    return { content: "The Monte Carlo simulator covers magnet rare earths only so far (the same network as flow_simulation). For other minerals use supply_disruption or supply_risk.", datasets: [] };
  const year = FLOW_YEARS.includes(Number(input.year)) ? Number(input.year) : 2025;
  const net = await loadFlowNetwork(year);
  const rng = (lo: unknown, hi: unknown, d: Range): Range => [Number.isFinite(Number(lo)) && lo !== null && lo !== undefined ? Number(lo) : d[0], Number.isFinite(Number(hi)) && hi !== null && hi !== undefined ? Number(hi) : d[1]];
  const prob = (x: unknown) => { const v = Number(x); return !Number.isFinite(v) ? 0.25 : v > 1 ? v / 100 : v; };
  let events: McEvent[];
  const preset = MC_PRESETS.find((p) => p.id === String(input.preset ?? ""));
  const raw = Array.isArray(input.events) ? (input.events as Record<string, unknown>[]) : [];
  if (raw.length) {
    events = [];
    for (const [i, e] of raw.slice(0, 8).entries()) {
      const c = String(e.country ?? "").trim();
      const country = ALIAS[c.toLowerCase()] ?? c.toUpperCase();
      const stage = STAGE[String(e.stage ?? "magnet").toLowerCase()] ?? "magnet";
      if (!net.nodes.some((n) => n.node === country && (stage === "all" || n.stage === stage))) {
        const at = (s: string) => net.nodes.filter((n) => n.stage === s && n.node !== "OTH").map((n) => n.name).join(", ");
        return { content: `No ${stage === "all" ? "" : stageName(stage) + " "}node for "${c}" in the rare-earth network. Mining: ${at("mine")}. Refining: ${at("refine")}. Magnets: ${at("magnet")}.`, datasets: [] };
      }
      const exempt = (Array.isArray(e.exempt) ? e.exempt : String(e.exempt ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean).map((s) => ALIAS[s.toLowerCase()] ?? s.toUpperCase());
      events.push({
        id: `e${i + 1}`, country, stage, kind: e.kind === "output_cut" ? "output_cut" : "export_cut", exempt, probability: prob(e.probability),
        pct: rng(e.cut_pct_min, e.cut_pct_max, [50, 100]), duration: rng(e.duration_min, e.duration_max, [30, 180]), start: rng(e.start_min, e.start_max, [0, 90]),
      });
    }
  } else events = (preset ?? MC_PRESETS[0]).events;
  const unc = {
    ...DEFAULT_UNC,
    ...(Number(input.stock_factor_min) > 0 || Number(input.stock_factor_max) > 0 ? { stockFactor: rng(input.stock_factor_min, input.stock_factor_max, DEFAULT_UNC.stockFactor) } : {}),
    ...(input.spare_pct_min !== undefined || input.spare_pct_max !== undefined ? { sparePct: rng(input.spare_pct_min, input.spare_pct_max, DEFAULT_UNC.sparePct) } : {}),
  };
  const runs = Math.max(50, Math.min(500, Number(input.runs) || 300)); // server cap: about 3 s for 500 runs
  const { cfg, summary: s } = runMonteCarlo(net, { runs, seed: Number(input.seed) || 1, days: Number(input.days) || DEFAULT_PARAMS.days, events, unc });
  const link = `/tools/risk/simulator/montecarlo?c=${encodeMc({ year, runs: cfg.runs, seed: cfg.seed, days: cfg.days, events: cfg.events, unc: cfg.unc })}`;
  const datasets: Dataset[] = [
    {
      id: "flow-mc-regions", title: `Rare-earth Monte Carlo (${net.year} network, ${s.runs} runs): demand not met by region`,
      columns: ["Region", "Runs short (%)", "Median not met (%)", "1-in-20 not met (%)", "Mean not met (%)"],
      rows: s.regions.map((g) => [g.name, g.pShort, g.p50, g.p95, g.mean]),
    },
    {
      id: "flow-mc-drivers", title: "What drives the result (top third vs bottom third of draws)",
      columns: ["Input", "Range drawn", "Rank correlation", "Swing (points of world demand unmet)"],
      rows: s.sensitivity.map((x) => [x.label, x.note, x.rho, x.swing]),
    },
  ];
  return {
    content: JSON.stringify({
      network_year: net.year, unit: net.unit, runs: s.runs, seed: s.seed, days: s.days,
      each_run: `one simulated ${s.days}-day period (not a year)`,
      statements: s.statements,
      chance_any_shortfall_pct: s.pAny, world_unmet_pct: s.shortfallPct, world_unmet_kt: s.shortfallKt, days_below_99pct: s.shortDays, worst_day_pct_of_normal: s.worstDayPct,
      events: s.events, regions: s.regions, drivers: s.sensitivity,
      montecarlo_page: link,
      limits: [
        "The event probabilities are assumptions (the user's or illustrative presets), not measured odds; results are conditional on them.",
        "Events are drawn independently; correlated shocks (a magnet ban together with an oxide squeeze) should be modelled as one event at every stage.",
        "Everything the flow simulator leaves out is left out here: prices, demand response, government stockpiles, magnets inside finished goods, light vs heavy rare earths.",
      ],
      credits: FLOW_CREDITS,
    }),
    datasets,
    evidence: FLOW_CREDITS.map((c) => ({ kind: "data", label: c, detail: `Rare-earth flow network ${net.year} (Monte Carlo)` }) as Evidence),
  };
}
