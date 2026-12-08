// Monte Carlo layer on the flow simulator (src/lib/flowsim.ts): runs the same day-by-day model many times with the disruption events and the
// model assumptions drawn at random from ranges the user sets, and summarises the spread of outcomes (median, 1-in-20 bad case, chance of any
// shortfall), which regions are hit most often, and which inputs drive the result (sensitivity ranking).
//
// Pure code with no database access: it runs in the browser (/tools/risk/simulator/montecarlo, in chunks so the page stays responsive) and on the
// server (flow_monte_carlo chat tool). Draws come from a seeded generator, so the same settings and seed give the same answer.
//
// The probabilities are the USER'S ASSUMPTIONS, not data: nobody can measure the chance of an export ban. Every result is conditional on them
// ("given these assumptions"), not a forecast of events, volumes or prices.

import { simulate, stageName, DEFAULT_PARAMS, type Disruption, type FlowNetwork, type FlowParams } from "./flowsim.ts";

export type Range = [number, number];

export type McEvent = {
  id: string;
  country: string; // node id (ISO3, EU, OTH)
  stage: string; // mine | refine | magnet | all
  kind: "export_cut" | "output_cut";
  exempt?: string[];
  probability: number; // chance the event happens during the run, 0-1 (an assumption)
  pct: Range; // size of the cut, % (drawn uniformly)
  duration: Range; // days the cut lasts (drawn uniformly; clipped at the end of the run)
  start: Range; // first day of the cut (drawn uniformly)
};

export type McUncertainty = {
  stockFactor: Range; // multiplies every stage's stock days (1 = the base assumption)
  sparePct: Range;
  rampDays: Range;
  lagDays: Range;
};

export type McConfig = { runs: number; seed: number; days: number; base: FlowParams; events: McEvent[]; unc: McUncertainty };

export const DEFAULT_UNC: McUncertainty = { stockFactor: [0.5, 1.5], sparePct: [5, 20], rampDays: [60, 180], lagDays: [20, 45] };
export const MAX_RUNS = 2000;

/** One run's drawn inputs. */
export type McDraw = {
  events: { id: string; on: boolean; pct: number; start: number; duration: number }[];
  stockFactor: number; sparePct: number; rampDays: number; lagDays: number;
};

/** One run's outcome. */
export type McOutcome = {
  shortfallPct: number; // world demand not met over the run, %
  shortfallKt: number;
  shortDays: number; // days on which the world got less than 99% of normal demand
  worstDayPct: number; // lowest share of normal world demand met on any day
  regions: Record<string, number>; // demand not met, % per region
};

export type McSensitivity = { input: string; label: string; rho: number; swing: number; note: string };
export type McRegion = { node: string; name: string; pShort: number; p50: number; p95: number; mean: number };
export type McSummary = {
  runs: number; seed: number; days: number;
  pAny: number; // share of runs with any world shortfall
  shortfallPct: { mean: number; p50: number; p90: number; p95: number; max: number };
  shortfallKt: { p50: number; p95: number };
  shortDays: { p50: number; p95: number; max: number };
  worstDayPct: { p50: number; p5: number };
  histogram: { from: number; to: number; count: number }[]; // runs WITH a shortfall only
  zeroRuns: number; // runs with no world shortfall (not in the histogram)
  regions: McRegion[];
  events: { id: string; label: string; probability: number; occurredShare: number; meanIfOn: number; meanIfOff: number }[];
  sensitivity: McSensitivity[];
  statements: string[];
};

// ---- seeded random numbers (mulberry32) ----
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const uni = (r: () => number, [lo, hi]: Range) => (hi > lo ? lo + (hi - lo) * r() : lo);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Clean a config from a page or a tool call: bounds, ordered ranges, at most MAX_RUNS runs. */
export function normalizeConfig(c: Partial<McConfig> & { events?: McEvent[] }): McConfig {
  const rng2 = (x: unknown, lo: number, hi: number, d: Range): Range => {
    const a = Array.isArray(x) ? x.map(Number) : d;
    const p = clamp(isFinite(a[0]) ? a[0] : d[0], lo, hi), q = clamp(isFinite(a[1]) ? a[1] : d[1], lo, hi);
    return p <= q ? [p, q] : [q, p];
  };
  const days = clamp(Math.round(Number(c.days) || DEFAULT_PARAMS.days), 30, 730);
  const u = c.unc ?? DEFAULT_UNC;
  return {
    runs: clamp(Math.round(Number(c.runs) || 500), 50, MAX_RUNS),
    seed: Math.round(Number(c.seed) || 1) >>> 0,
    days,
    base: { ...DEFAULT_PARAMS, ...(c.base ?? {}), days },
    events: (c.events ?? []).slice(0, 8).map((e, i) => ({
      id: e.id || `e${i + 1}`, country: e.country, stage: e.stage, kind: e.kind === "output_cut" ? "output_cut" : "export_cut", exempt: e.exempt ?? [],
      probability: clamp(Number(e.probability) || 0, 0, 1), pct: rng2(e.pct, 1, 100, [50, 100]), duration: rng2(e.duration, 1, 730, [30, 180]),
      start: rng2(e.start, 0, days - 1, [0, 0]),
    })),
    unc: { stockFactor: rng2(u.stockFactor, 0, 5, DEFAULT_UNC.stockFactor), sparePct: rng2(u.sparePct, 0, 100, DEFAULT_UNC.sparePct), rampDays: rng2(u.rampDays, 1, 730, DEFAULT_UNC.rampDays), lagDays: rng2(u.lagDays, 0, 120, DEFAULT_UNC.lagDays) },
  };
}

/** All runs' inputs, drawn up front from the seed (so a run can be computed in any order or chunk). */
export function drawAll(cfg: McConfig): McDraw[] {
  const r = rng(cfg.seed);
  return Array.from({ length: cfg.runs }, () => ({
    events: cfg.events.map((e) => {
      const on = r() < e.probability;
      const pct = uni(r, e.pct), start = Math.round(uni(r, e.start)), duration = Math.round(uni(r, e.duration));
      return { id: e.id, on, pct, start, duration };
    }),
    stockFactor: uni(r, cfg.unc.stockFactor), sparePct: uni(r, cfg.unc.sparePct), rampDays: Math.max(1, Math.round(uni(r, cfg.unc.rampDays))), lagDays: Math.round(uni(r, cfg.unc.lagDays)),
  }));
}

export function runOne(net: FlowNetwork, cfg: McConfig, d: McDraw): McOutcome {
  const ds: Disruption[] = [];
  cfg.events.forEach((e, i) => {
    const x = d.events[i];
    if (x.on) ds.push({ country: e.country, stage: e.stage, kind: e.kind, pct: x.pct, startDay: x.start, durationDays: x.duration, exempt: e.exempt });
  });
  const p: FlowParams = {
    days: cfg.days,
    stockDays: Object.fromEntries(Object.entries(cfg.base.stockDays).map(([k, v]) => [k, v * d.stockFactor])),
    sparePct: d.sparePct, rampDays: d.rampDays, lagDays: d.lagDays,
  };
  const res = simulate(net, ds, p);
  return {
    shortfallPct: res.totalDemandKt > 0 ? (100 * res.totalShortfallKt) / res.totalDemandKt : 0,
    shortfallKt: res.totalShortfallKt,
    shortDays: res.series.filter((s) => s.world < 99).length,
    worstDayPct: res.series.reduce((m, s) => Math.min(m, s.world), 100),
    regions: Object.fromEntries(res.regions.map((g) => [g.node, g.shortfallPct])),
  };
}

/** Runs everything at once (server, tests). The page uses drawAll + runOne in chunks instead. */
export function runMonteCarlo(net: FlowNetwork, cfgIn: Partial<McConfig> & { events?: McEvent[] }): { cfg: McConfig; draws: McDraw[]; outs: McOutcome[]; summary: McSummary } {
  const cfg = normalizeConfig(cfgIn);
  const draws = drawAll(cfg);
  const outs = draws.map((d) => runOne(net, cfg, d));
  return { cfg, draws, outs, summary: summarize(net, cfg, draws, outs) };
}

// ---- statistics ----
export function quantile(xs: number[], q: number) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}
function ranks(xs: number[]) {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(xs.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[idx[k][1]] = avg;
    i = j + 1;
  }
  return out;
}
/** Spearman rank correlation (0 when either side is constant). */
export function spearman(a: number[], b: number[]) {
  const ra = ranks(a), rb = ranks(b), n = a.length;
  if (n < 3) return 0;
  const ma = ra.reduce((s, x) => s + x, 0) / n, mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : 0);

export function eventLabel(net: FlowNetwork, e: McEvent) {
  const nm = net.nodes.find((n) => n.node === e.country)?.name ?? e.country;
  return `${nm} ${e.kind === "export_cut" ? "export cut" : "output cut"} at ${e.stage === "all" ? "every stage" : stageName(e.stage)}`;
}

export function summarize(net: FlowNetwork, cfg: McConfig, draws: McDraw[], outs: McOutcome[]): McSummary {
  const n = outs.length;
  const sp = outs.map((o) => o.shortfallPct);
  const maxSp = Math.max(0, ...sp);
  // histogram of the runs that fell short, over 0..top, 20 bins (top at least 1%); runs with no shortfall are counted separately
  const top = Math.max(1, Math.ceil(maxSp));
  const bins = 20, w = top / bins;
  const histogram = Array.from({ length: bins }, (_, i) => ({ from: r2(i * w), to: r2((i + 1) * w), count: 0 }));
  for (const x of sp) if (x > 0.05) histogram[Math.min(bins - 1, Math.floor(x / w))].count++;

  const useNodes = net.nodes.filter((x) => x.stage === net.stages[net.stages.length - 1]);
  const regions: McRegion[] = useNodes.map((u) => {
    const xs = outs.map((o) => o.regions[u.node] ?? 0);
    return { node: u.node, name: u.name, pShort: r1((100 * xs.filter((x) => x > 0.05).length) / Math.max(1, n)), p50: r1(quantile(xs, 0.5)), p95: r1(quantile(xs, 0.95)), mean: r1(mean(xs)) };
  }).sort((a, b) => b.p95 - a.p95 || b.mean - a.mean);

  const events = cfg.events.map((e, i) => {
    const on = outs.filter((_, k) => draws[k].events[i].on).map((o) => o.shortfallPct);
    const off = outs.filter((_, k) => !draws[k].events[i].on).map((o) => o.shortfallPct);
    return { id: e.id, label: eventLabel(net, e), probability: e.probability, occurredShare: r1((100 * on.length) / Math.max(1, n)), meanIfOn: r2(mean(on)), meanIfOff: r2(mean(off)) };
  });

  // sensitivity: rank correlation of each drawn input with world shortfall; swing = mean outcome in the top third minus the bottom third of that input
  // (for an event: its size = on x cut% x share of the run it lasts, so an event that does not happen counts as size 0)
  const inputs: { input: string; label: string; xs: number[]; note: string }[] = [
    ...cfg.events.map((e, i) => ({
      input: e.id, label: eventLabel(net, e),
      xs: draws.map((d) => { const x = d.events[i]; return x.on ? (x.pct / 100) * Math.max(0, Math.min(x.duration, cfg.days - x.start)) / cfg.days : 0; }),
      note: `whether it happens (${Math.round(100 * e.probability)}% chance), how deep (${e.pct[0]}-${e.pct[1]}%) and how long (${e.duration[0]}-${e.duration[1]} days)`,
    })),
    { input: "stock", label: "Stocks held", xs: draws.map((d) => d.stockFactor), note: `${cfg.unc.stockFactor[0]}x to ${cfg.unc.stockFactor[1]}x the base stock days` },
    { input: "spare", label: "Spare capacity elsewhere", xs: draws.map((d) => d.sparePct), note: `${cfg.unc.sparePct[0]}-${cfg.unc.sparePct[1]}% of normal output` },
    { input: "ramp", label: "Time to bring spare capacity on line", xs: draws.map((d) => d.rampDays), note: `${cfg.unc.rampDays[0]}-${cfg.unc.rampDays[1]} days` },
    { input: "lag", label: "Shipping time", xs: draws.map((d) => d.lagDays), note: `${cfg.unc.lagDays[0]}-${cfg.unc.lagDays[1]} days` },
  ];
  const sensitivity: McSensitivity[] = inputs.map((x) => {
    const order = x.xs.map((v, i) => [v, sp[i]] as const).sort((a, b) => a[0] - b[0]);
    const third = Math.max(1, Math.floor(order.length / 3));
    const swing = mean(order.slice(-third).map((o) => o[1])) - mean(order.slice(0, third).map((o) => o[1]));
    return { input: x.input, label: x.label, rho: r2(spearman(x.xs, sp)), swing: r2(swing), note: x.note };
  }).sort((a, b) => Math.abs(b.rho) - Math.abs(a.rho));

  const sd = outs.map((o) => o.shortDays);
  const summary: McSummary = {
    runs: n, seed: cfg.seed, days: cfg.days,
    pAny: r1((100 * sp.filter((x) => x > 0.05).length) / Math.max(1, n)),
    shortfallPct: { mean: r2(mean(sp)), p50: r2(quantile(sp, 0.5)), p90: r2(quantile(sp, 0.9)), p95: r2(quantile(sp, 0.95)), max: r2(maxSp) },
    shortfallKt: { p50: r2(quantile(outs.map((o) => o.shortfallKt), 0.5)), p95: r2(quantile(outs.map((o) => o.shortfallKt), 0.95)) },
    shortDays: { p50: Math.round(quantile(sd, 0.5)), p95: Math.round(quantile(sd, 0.95)), max: Math.max(0, ...sd) },
    worstDayPct: { p50: r1(quantile(outs.map((o) => o.worstDayPct), 0.5)), p5: r1(quantile(outs.map((o) => o.worstDayPct), 0.05)) },
    histogram, zeroRuns: sp.filter((x) => x <= 0.05).length, regions, events, sensitivity, statements: [],
  };
  summary.statements = mcStatements(net, cfg, summary);
  return summary;
}

/** Plain sentences, every number from the summary; always framed as conditional on the stated assumptions. */
export function mcStatements(net: FlowNetwork, cfg: McConfig, s: McSummary): string[] {
  const out: string[] = [];
  out.push(`Across ${s.runs} simulated ${cfg.days}-day periods on the ${net.year} rare-earth network, given the assumptions below:`);
  out.push(s.pAny > 0
    ? `Some world demand goes unmet in ${s.pAny}% of runs. The median run loses ${s.shortfallPct.p50}% of demand; the 1-in-20 bad case loses ${s.shortfallPct.p95}% (${s.shortfallKt.p95} kt) or more, and the worst run ${s.shortfallPct.max}%.`
    : `No run left world demand unmet: stocks and spare capacity covered every drawn disruption.`);
  if (s.shortDays.p95 > 0) out.push(`Days with world supply below 99% of normal: median ${s.shortDays.p50}, 1-in-20 case ${s.shortDays.p95} or more; on the worst day of a 1-in-20 run the world gets ${s.worstDayPct.p5}% of normal supply.`);
  const hit = s.regions.filter((g) => g.pShort > 0).slice(0, 5);
  if (hit.length) out.push(`Most exposed: ${hit.map((g) => `${g.name} (short in ${g.pShort}% of runs; 1-in-20 case ${g.p95}% of its demand unmet)`).join("; ")}.`);
  const top = s.sensitivity.filter((x) => Math.abs(x.rho) >= 0.1).slice(0, 3);
  if (top.length) out.push(`What drives the result most: ${top.map((x) => `${x.label} (rank correlation ${x.rho}${x.swing ? `; top third vs bottom third of draws ${x.swing > 0 ? "+" : ""}${x.swing} points of demand unmet` : ""})`).join("; ")}.`);
  for (const e of s.events) out.push(`${e.label}: assumed ${Math.round(100 * e.probability)}% chance, happened in ${e.occurredShare}% of runs; mean demand unmet ${e.meanIfOn}% when it happened vs ${e.meanIfOff}% when it did not.`);
  out.push(`Ranges drawn: stocks ${cfg.unc.stockFactor[0]}-${cfg.unc.stockFactor[1]}x base (${Object.entries(cfg.base.stockDays).map(([k, v]) => `${v} days at ${stageName(k)}`).join(", ")}), spare capacity ${cfg.unc.sparePct[0]}-${cfg.unc.sparePct[1]}%, ramp-up ${cfg.unc.rampDays[0]}-${cfg.unc.rampDays[1]} days, shipping ${cfg.unc.lagDays[0]}-${cfg.unc.lagDays[1]} days; seed ${s.seed}.`);
  out.push("The event probabilities are assumptions, not measured odds. This is a stress test of the recorded network under stated assumptions, not a forecast of events, volumes or prices.");
  return out;
}

// ---- presets (illustrative probabilities - labelled as such wherever shown) ----
export const MC_PRESETS: { id: string; label: string; note: string; events: McEvent[] }[] = [
  {
    id: "china-controls", label: "China export controls (illustrative odds)",
    note: "One China magnet export cut and one oxide licensing squeeze, each with an assumed chance. The odds are placeholders to change, not estimates.",
    events: [
      { id: "cn-magnet", country: "CHN", stage: "magnet", kind: "export_cut", probability: 0.25, pct: [50, 100], duration: [30, 180], start: [0, 90] },
      { id: "cn-oxide", country: "CHN", stage: "refine", kind: "export_cut", probability: 0.35, pct: [25, 75], duration: [60, 180], start: [0, 120] },
    ],
  },
  {
    id: "outages", label: "Mine and plant outages (illustrative odds)",
    note: "Myanmar mining stoppage, a Malaysian refinery outage and an Australian mine outage, each with an assumed chance. With the default buffers these rarely or never leave demand unmet: stocks and spare capacity absorb them. Narrow the stock and spare-capacity ranges to find where they start to bite.",
    events: [
      { id: "mm-mine", country: "MMR", stage: "mine", kind: "output_cut", probability: 0.3, pct: [50, 100], duration: [30, 180], start: [0, 120] },
      { id: "mys-refine", country: "MYS", stage: "refine", kind: "output_cut", probability: 0.15, pct: [100, 100], duration: [30, 120], start: [0, 150] },
      { id: "aus-mine", country: "AUS", stage: "mine", kind: "output_cut", probability: 0.1, pct: [50, 100], duration: [30, 90], start: [0, 150] },
    ],
  },
  {
    id: "assumptions-only", label: "Certain China magnet ban, uncertain buffers",
    note: "The ban happens for sure (100% magnet export cut for 90-180 days); only stocks, spare capacity and shipping are uncertain - shows how much the buffers matter.",
    events: [{ id: "cn-ban", country: "CHN", stage: "magnet", kind: "export_cut", probability: 1, pct: [100, 100], duration: [90, 180], start: [0, 0] }],
  },
];

// ---- share a set-up in a link (?c=...) ----
export type McShare = { year: number; runs: number; seed: number; days: number; events: McEvent[]; unc: McUncertainty };
const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function encodeMc(x: McShare): string {
  return b64(JSON.stringify({
    y: x.year, r: x.runs, s: x.seed, d: x.days,
    e: x.events.map((e) => [e.country, e.stage, e.kind === "output_cut" ? "o" : "e", e.probability, e.pct, e.duration, e.start, (e.exempt ?? []).join(".")]),
    u: [x.unc.stockFactor, x.unc.sparePct, x.unc.rampDays, x.unc.lagDays],
  }));
}
export function decodeMc(code: string | null | undefined): McShare | null {
  if (!code) return null;
  try {
    const j = JSON.parse(atob(code.replace(/-/g, "+").replace(/_/g, "/")));
    const id = (v: unknown) => String(v ?? "").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase();
    const stage = (v: unknown) => (["mine", "refine", "magnet", "all"].includes(String(v)) ? String(v) : "magnet");
    const cfg = normalizeConfig({
      runs: j.r, seed: j.s, days: j.d,
      events: (Array.isArray(j.e) ? j.e : []).map((a: unknown[], i: number) => ({
        id: `e${i + 1}`, country: id(a[0]), stage: stage(a[1]), kind: a[2] === "o" ? "output_cut" : "export_cut", probability: Number(a[3]),
        pct: a[4] as Range, duration: a[5] as Range, start: a[6] as Range, exempt: String(a[7] ?? "").split(".").map(id).filter(Boolean),
      })),
      unc: Array.isArray(j.u) ? { stockFactor: j.u[0], sparePct: j.u[1], rampDays: j.u[2], lagDays: j.u[3] } : DEFAULT_UNC,
    });
    const year = [2025, 2030, 2035, 2040].includes(Number(j.y)) ? Number(j.y) : 2025;
    return { year, runs: cfg.runs, seed: cfg.seed, days: cfg.days, events: cfg.events, unc: cfg.unc };
  } catch {
    return null;
  }
}
