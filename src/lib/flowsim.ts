// Supply-chain flow simulator: a daily stock-and-flow model run over the country network in markets.flow_nodes / markets.flow_edges
// (built by lithosurfer-work/gold_schema/build_flow_network_ree.py). Pure code with no database access, so it runs both in the browser (Simulator tab
// on /tools/risk) and on the server (flow_simulation chat tool).
//
// Each stage (mine -> refine -> magnet -> use) is a set of country nodes. Each day every node makes what it can from its input stock, up to its
// capacity, and ships it along its recorded edges in the base-year shares. Cross-border shipments arrive after a shipping lag. A disruption cuts a
// country's output or its exports at one stage. Other countries with spare capacity ramp it up over a set number of days and send the extra to the
// buyers that are short. Consumers draw down their stocks and record a shortfall when stocks run out.
//
// This is scenario arithmetic on the recorded network plus the labelled assumptions in FlowParams. It is not a forecast of events or prices.

export type FlowNode = { stage: string; node: string; name: string; kt: number; basis: string; source: string };
export type FlowEdge = { from_stage: string; from_node: string; to_stage: string; to_node: string; kt: number; basis: string; note: string };
export type FlowNetwork = { network: string; year: number; unit: string; stages: string[]; nodes: FlowNode[]; edges: FlowEdge[]; sectors: { sector: string; share: number }[] };

export type Disruption = {
  country: string; // node id (ISO3 or group id: EU, OTH)
  stage: string; // a stage id, or "all"
  kind: "export_cut" | "output_cut";
  pct: number; // 0-100
  startDay?: number;
  durationDays?: number | null; // null or undefined = to the end of the run
  exempt?: string[]; // buyers an export cut does not apply to
};

export type FlowParams = {
  days: number;
  stockDays: Record<string, number>; // input stock held by nodes at each stage, in days of normal use
  sparePct: number; // spare capacity other producers can add, % of their normal output
  rampDays: number; // days for that spare capacity to come fully on line
  lagDays: number; // days for a cross-border shipment to arrive (domestic flows arrive the same day)
};

export const DEFAULT_PARAMS: FlowParams = { days: 180, stockDays: { refine: 30, magnet: 45, use: 60 }, sparePct: 10, rampDays: 90, lagDays: 30 };

export type RegionResult = {
  node: string; name: string; demandKt: number; shortfallKt: number; shortfallPct: number; worstDayPct: number; // worst day: % of daily demand met
  firstShortDay: number | null; recoveredDay: number | null;
};
export type StageResult = { stage: string; normalKt: number; deliveredKt: number; pct: number };
export type FlowResult = {
  days: number;
  series: { day: number; world: number; regions: Record<string, number> }[]; // % of normal daily demand met
  regions: RegionResult[];
  stages: StageResult[];
  sectors: { sector: string; shortfallKt: number }[];
  withheldKt: number; // exports held back by the disrupting countries
  spareUsedKt: number; // extra output from spare capacity
  totalDemandKt: number; totalShortfallKt: number;
  statements: string[];
};

const key = (stage: string, node: string) => `${stage}:${node}`;
const r1 = (x: number) => Math.round(x * 10) / 10;

function active(d: Disruption, day: number) {
  const s = d.startDay ?? 0;
  return day >= s && (d.durationDays === null || d.durationDays === undefined || day < s + d.durationDays);
}
const hits = (d: Disruption, stage: string, node: string) => d.country === node && (d.stage === "all" || d.stage === stage);

export function simulate(net: FlowNetwork, disruptions: Disruption[], p: FlowParams = DEFAULT_PARAMS): FlowResult {
  const days = Math.max(1, Math.min(730, Math.round(p.days)));
  const stages = net.stages;
  const stageIdx = new Map(stages.map((s, i) => [s, i]));
  const nodes = net.nodes.filter((n) => stageIdx.has(n.stage));
  const byKey = new Map(nodes.map((n) => [key(n.stage, n.node), n]));
  const edges = net.edges.filter((e) => byKey.has(key(e.from_stage, e.from_node)) && byKey.has(key(e.to_stage, e.to_node)) && e.kt > 0);
  const out = new Map<string, typeof edges>();
  const inb = new Map<string, number>();
  for (const e of edges) {
    const f = key(e.from_stage, e.from_node);
    if (!out.has(f)) out.set(f, []);
    out.get(f)!.push(e);
    const t = key(e.to_stage, e.to_node);
    inb.set(t, (inb.get(t) ?? 0) + e.kt / 365);
  }
  const lastStage = stages[stages.length - 1];
  const daily0 = new Map(nodes.map((n) => [key(n.stage, n.node), n.kt / 365])); // normal daily output (or use, for the last stage)
  const need0 = (k: string) => inb.get(k) ?? 0; // normal daily input
  const isSource = (k: string) => !inb.has(k);

  // input stocks and the shipping pipeline (arrivals by day, per receiving node)
  const stock = new Map<string, number>();
  for (const n of nodes) {
    const k = key(n.stage, n.node);
    if (!isSource(k)) stock.set(k, (p.stockDays[n.stage] ?? 0) * need0(k));
  }
  const lag = Math.max(0, Math.round(p.lagDays));
  const arrivals: Map<string, number>[] = Array.from({ length: days + lag + 1 }, () => new Map());
  const addArrival = (day: number, k: string, x: number) => { if (x > 0 && day < arrivals.length) arrivals[day].set(k, (arrivals[day].get(k) ?? 0) + x); };
  // shipments already on the water at day 0
  for (const e of edges) {
    if (e.from_node === e.to_node || lag === 0) continue;
    for (let d = 0; d < lag; d++) addArrival(d, key(e.to_stage, e.to_node), e.kt / 365);
  }

  const useNodes = nodes.filter((n) => n.stage === lastStage);
  const regionShort = new Map(useNodes.map((n) => [n.node, { short: 0, demand: 0, worst: 100, first: null as number | null, rec: null as number | null }]));
  const stageDelivered = new Map(stages.map((s) => [s, 0]));
  const series: FlowResult["series"] = [];
  let withheld = 0, spareUsed = 0;
  const anyStart = disruptions.length ? Math.min(...disruptions.map((d) => d.startDay ?? 0)) : Infinity;
  let lastShort = new Map<string, number>(); // yesterday's input shortfall per node (what buyers ask spare capacity for)

  for (let day = 0; day < days; day++) {
    // arrivals land in stock
    for (const [k, x] of arrivals[day]) stock.set(k, (stock.get(k) ?? 0) + x);
    const usedToday = new Map<string, number>();
    const todayIn = new Map<string, number>(); // what each node received today (domestic + arrivals), to measure shortfalls
    for (const [k, x] of arrivals[day]) todayIn.set(k, (todayIn.get(k) ?? 0) + x);
    const ramp = day < anyStart ? 0 : Math.min(1, (day - anyStart + 1) / Math.max(1, p.rampDays));

    for (const st of stages) {
      const isUse = st === lastStage;
      for (const n of nodes.filter((x) => x.stage === st)) {
        const k = key(st, n.node);
        const base = daily0.get(k) ?? 0;
        if (isUse) {
          const have = stock.get(k) ?? 0;
          const used = Math.min(base, have);
          stock.set(k, have - used);
          const r = regionShort.get(n.node)!;
          r.demand += base;
          r.short += base - used;
          const pct = base > 0 ? (100 * used) / base : 100;
          if (pct < r.worst) r.worst = pct;
          if (pct < 99 && r.first === null) r.first = day;
          if (pct >= 99 && r.first !== null && r.rec === null) r.rec = day;
          if (pct < 99) r.rec = null;
          stageDelivered.set(st, (stageDelivered.get(st) ?? 0) + used);
          usedToday.set(n.node, used);
          continue;
        }
        const ds = disruptions.filter((d) => active(d, day) && hits(d, st, n.node));
        const outCut = Math.min(100, ds.filter((d) => d.kind === "output_cut").reduce((a, d) => a + d.pct, 0)) / 100;
        const disrupted = ds.length > 0;
        const spare = disrupted ? 0 : (p.sparePct / 100) * ramp * base;
        const capacity = base * (1 - outCut) + spare;
        const have = isSource(k) ? Infinity : stock.get(k) ?? 0;
        const make = Math.min(capacity, have, base * (1 - outCut) + spare);
        const normal = Math.min(make, base * (1 - outCut));
        let extra = make - normal;
        // normal flows, in base shares; export cuts hold back the foreign part
        const es = out.get(k) ?? [];
        const tot = es.reduce((a, e) => a + e.kt, 0);
        const exportCut = ds.filter((d) => d.kind === "export_cut");
        let made = 0;
        for (const e of es) {
          let x = (normal * e.kt) / tot;
          const foreign = e.to_node !== n.node;
          if (foreign) {
            const cut = Math.min(100, exportCut.filter((d) => !(d.exempt ?? []).includes(e.to_node)).reduce((a, d) => a + d.pct, 0)) / 100;
            withheld += x * cut;
            x *= 1 - cut;
          }
          made += x;
          const tk = key(e.to_stage, e.to_node);
          if (foreign && lag > 0) addArrival(day + lag, tk, x);
          else { stock.set(tk, (stock.get(tk) ?? 0) + x); todayIn.set(tk, (todayIn.get(tk) ?? 0) + x); }
        }
        // spare output goes to next-stage buyers that were short yesterday, in proportion to their shortfall
        if (extra > 0) {
          const nextStage = stages[(stageIdx.get(st) ?? 0) + 1];
          const asks = [...lastShort].filter(([kk, s]) => s > 0 && kk.startsWith(nextStage + ":"));
          const askTot = asks.reduce((a, [, s]) => a + s, 0);
          if (askTot > 0) {
            const give = Math.min(extra, askTot);
            for (const [tk, s] of asks) {
              const x = (give * s) / askTot;
              const toNode = tk.split(":")[1];
              if (toNode !== n.node && lag > 0) addArrival(day + lag, tk, x);
              else { stock.set(tk, (stock.get(tk) ?? 0) + x); todayIn.set(tk, (todayIn.get(tk) ?? 0) + x); }
            }
            spareUsed += give;
            made += give;
            extra -= give;
          }
        }
        // inputs actually used
        if (!isSource(k)) stock.set(k, (stock.get(k) ?? 0) - (normal + (make - normal - extra)));
        stageDelivered.set(st, (stageDelivered.get(st) ?? 0) + made);
      }
    }
    // shortfalls to ask spare capacity for tomorrow: normal input minus what arrived, plus any stock below its starting level, spread over the ramp
    const nextShort = new Map<string, number>();
    for (const n of nodes) {
      const k = key(n.stage, n.node);
      if (isSource(k)) continue;
      const gap = Math.max(0, need0(k) - (todayIn.get(k) ?? 0));
      const target = (p.stockDays[n.stage] ?? 0) * need0(k);
      const refill = Math.max(0, target - (stock.get(k) ?? 0)) / 90;
      if (gap + refill > 1e-9) nextShort.set(k, gap + refill);
    }
    lastShort = nextShort;
    const regions: Record<string, number> = {};
    let wDem = 0, wUsed = 0;
    for (const n of useNodes) {
      const base = daily0.get(key(n.stage, n.node)) ?? 0;
      const u = usedToday.get(n.node) ?? 0;
      regions[n.node] = base > 0 ? r1((100 * u) / base) : 100;
      wDem += base;
      wUsed += u;
    }
    series.push({ day, world: wDem > 0 ? r1((100 * wUsed) / wDem) : 100, regions });
  }
  const regionsOut: RegionResult[] = useNodes.map((n) => {
    const r = regionShort.get(n.node)!;
    return {
      node: n.node, name: n.name, demandKt: r1(r.demand), shortfallKt: r1(r.short), shortfallPct: r.demand > 0 ? r1((100 * r.short) / r.demand) : 0,
      worstDayPct: r1(r.worst), firstShortDay: r.first, recoveredDay: r.first !== null ? r.rec : null,
    };
  }).sort((a, b) => b.shortfallKt - a.shortfallKt);
  const totalDemand = regionsOut.reduce((a, r) => a + r.demandKt, 0);
  const totalShort = regionsOut.reduce((a, r) => a + r.shortfallKt, 0);
  const stagesOut: StageResult[] = stages.map((s) => {
    const normal = nodes.filter((n) => n.stage === s).reduce((a, n) => a + n.kt / 365, 0) * days;
    const dl = stageDelivered.get(s) ?? 0;
    return { stage: s, normalKt: r1(normal), deliveredKt: r1(dl), pct: normal > 0 ? r1((100 * dl) / normal) : 100 };
  });
  return {
    days, series, regions: regionsOut, stages: stagesOut,
    sectors: net.sectors.map((s) => ({ sector: s.sector, shortfallKt: r1(totalShort * s.share) })),
    withheldKt: r1(withheld), spareUsedKt: r1(spareUsed), totalDemandKt: r1(totalDemand), totalShortfallKt: r1(totalShort), statements: [],
  };
}

const STAGE_NAMES: Record<string, string> = { feed: "unallocated feed", mine: "mining", refine: "separation and refining", magnet: "magnet making", use: "use" };
export const stageName = (s: string) => STAGE_NAMES[s] ?? s;

/** Plain sentences for a result, used by the Simulator page and the chat tool (every number comes from the result). */
export function describe(net: FlowNetwork, ds: Disruption[], p: FlowParams, r: FlowResult): string[] {
  const nm = (id: string) => net.nodes.find((n) => n.node === id)?.name ?? id;
  const out: string[] = [];
  for (const d of ds) {
    const when = `${d.startDay ? `from day ${d.startDay}` : "from day 0"}${d.durationDays ? ` for ${d.durationDays} days` : ` for the whole ${p.days}-day run`}`;
    const what = d.kind === "export_cut" ? `cuts ${d.pct}% of its exports` : `cuts ${d.pct}% of its output`;
    out.push(`Scenario: ${nm(d.country)} ${what} at the ${d.stage === "all" ? "every" : stageName(d.stage)} stage ${when}${d.exempt?.length ? ` (exempt: ${d.exempt.map(nm).join(", ")})` : ""}.`);
  }
  const pct = r.totalDemandKt > 0 ? (100 * r.totalShortfallKt) / r.totalDemandKt : 0;
  out.push(r.totalShortfallKt > 0
    ? `Over ${r.days} days, ${r.totalShortfallKt} kt of ${r.totalDemandKt} kt demand (${r1(pct)}%) is not met, in ${net.unit}.`
    : `Over ${r.days} days all demand is met: stocks${r.spareUsedKt > 0 ? " and spare capacity elsewhere" : ""} cover the gap.`);
  const hit = r.regions.filter((g) => g.shortfallKt > 0).slice(0, 6);
  for (const g of hit) {
    out.push(`${g.name}: ${g.shortfallPct}% of its demand not met (${g.shortfallKt} kt); first short on day ${g.firstShortDay}, lowest day ${g.worstDayPct}% of normal supply${g.recoveredDay !== null ? `, back to normal by day ${g.recoveredDay}` : ""}.`);
  }
  const safe = r.regions.filter((g) => g.shortfallKt === 0).map((g) => g.name);
  if (hit.length && safe.length) out.push(`Not short: ${safe.join(", ")}.`);
  if (r.withheldKt > 0) out.push(`Exports held back: ${r.withheldKt} kt.`);
  if (r.spareUsedKt > 0) out.push(`Spare capacity elsewhere (${p.sparePct}% of normal output, full after ${p.rampDays} days) added ${r.spareUsedKt} kt.`);
  const st = r.stages.filter((s) => s.pct < 99.5 && s.stage !== "feed");
  if (st.length) out.push(`Output by stage over the run: ${st.map((s) => `${stageName(s.stage)} ${s.pct}% of normal`).join("; ")}.`);
  if (r.totalShortfallKt > 0) out.push(`Shortfall by end use (IEA ${net.year <= 2025 ? "2025" : String(net.year)} shares, the same in every region): ${r.sectors.map((s) => `${s.sector} ${s.shortfallKt} kt`).join("; ")}.`);
  out.push(`Assumptions: stocks of ${Object.entries(p.stockDays).map(([k, v]) => `${v} days at ${stageName(k)}`).join(", ")}; shipping takes ${p.lagDays} days; other producers can add ${p.sparePct}% over ${p.rampDays} days. Scenario arithmetic on the recorded network, not a forecast.`);
  return out;
}
