// Scenario brief for the flow simulator: a one-page written judgement of one scenario, with the regions hit, a sensitivity table (the same
// scenario re-run with different assumptions) and what the model does not know. Pure code: used by the brief page
// (/tools/risk/simulator/brief) and the flow_simulation chat tool. Every number comes from simulate(); the wording is fixed templates, no AI.

import { simulate, stageName, DEFAULT_PARAMS, type Disruption, type FlowNetwork, type FlowParams, type FlowResult } from "./flowsim.ts";

export type Scenario = { year: number; ds: Disruption[]; p: FlowParams };

// ---- scenario <-> URL ---------------------------------------------------------------------------------------------------------------------
// Compact, URL-safe: base64url of JSON {y, d: [[country, stage, kind(e|o), pct, start, duration|0, exempt "A.B"]], p: [days, refine, magnet, use, spare, ramp, lag]}
export function encodeScenario(s: Scenario): string {
  const j = {
    y: s.year,
    d: s.ds.map((d) => [d.country, d.stage, d.kind === "output_cut" ? "o" : "e", d.pct, d.startDay ?? 0, d.durationDays ?? 0, (d.exempt ?? []).join(".")]),
    p: [s.p.days, s.p.stockDays.refine ?? 0, s.p.stockDays.magnet ?? 0, s.p.stockDays.use ?? 0, s.p.sparePct, s.p.rampDays, s.p.lagDays],
  };
  return btoa(JSON.stringify(j)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const num = (x: unknown, lo: number, hi: number, dflt: number) => (Number.isFinite(Number(x)) ? Math.max(lo, Math.min(hi, Number(x))) : dflt);
const id = (x: unknown) => String(x ?? "").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase();

export function decodeScenario(code: string | null | undefined): Scenario | null {
  if (!code) return null;
  try {
    const j = JSON.parse(atob(code.replace(/-/g, "+").replace(/_/g, "/")));
    const st = (x: unknown) => (["mine", "refine", "magnet", "all"].includes(String(x)) ? String(x) : "magnet");
    const ds: Disruption[] = (Array.isArray(j.d) ? j.d : []).slice(0, 6).map((a: unknown[]) => ({
      country: id(a[0]), stage: st(a[1]), kind: a[2] === "o" ? "output_cut" : "export_cut", pct: num(a[3], 1, 100, 100), startDay: num(a[4], 0, 700, 0),
      durationDays: num(a[5], 0, 730, 0) || null, exempt: String(a[6] ?? "").split(".").map(id).filter(Boolean),
    }));
    const p = Array.isArray(j.p) ? j.p : [];
    return {
      year: [2025, 2030, 2035, 2040].includes(Number(j.y)) ? Number(j.y) : 2025,
      ds,
      p: {
        days: num(p[0], 30, 730, DEFAULT_PARAMS.days), stockDays: { refine: num(p[1], 0, 365, 30), magnet: num(p[2], 0, 365, 45), use: num(p[3], 0, 365, 60) },
        sparePct: num(p[4], 0, 100, DEFAULT_PARAMS.sparePct), rampDays: num(p[5], 1, 730, DEFAULT_PARAMS.rampDays), lagDays: num(p[6], 0, 120, DEFAULT_PARAMS.lagDays),
      },
    };
  } catch {
    return null;
  }
}

// ---- the brief ------------------------------------------------------------------------------------------------------------------------------
export type SensitivityRow = { case: string; shortfallKt: number; shortfallPct: number; firstShortDay: number | null; worstRegion: string };
export type Brief = {
  title: string;
  scenario: string[];
  keyJudgement: string[];
  result: FlowResult;
  sensitivity: SensitivityRow[];
  drivers: string[];
  unknowns: string[];
  assumptions: string[];
  method: string[];
};

const r1 = (x: number) => Math.round(x * 10) / 10;
const pct = (a: number, b: number) => (b > 0 ? r1((100 * a) / b) : 0);
const firstShort = (r: FlowResult) => {
  const f = r.regions.map((g) => g.firstShortDay).filter((x): x is number => x !== null);
  return f.length ? Math.min(...f) : null;
};

export function scenarioTitle(net: FlowNetwork, ds: Disruption[]): string {
  if (!ds.length) return "Baseline (no disruption)";
  const nm = (c: string) => net.nodes.find((n) => n.node === c)?.name ?? c;
  return ds.map((d) => {
    const what = d.kind === "export_cut" ? (d.stage === "all" ? "rare-earth exports" : d.stage === "magnet" ? "magnet exports" : d.stage === "refine" ? "oxide and metal exports" : "ore and concentrate exports") : (d.stage === "all" ? "rare-earth output" : `${stageName(d.stage)} output`);
    const verb = d.pct >= 100 ? (d.kind === "export_cut" ? "halts" : "stops") : `cuts ${d.pct}% of`;
    const dur = d.durationDays ? ` for ${d.durationDays} days` : "";
    const ex = d.exempt?.length ? ` (${d.exempt.map(nm).join(", ")} exempt)` : "";
    return `${nm(d.country)} ${verb} ${what}${dur}${ex}`;
  }).join("; ");
}

export function buildBrief(net: FlowNetwork, ds: Disruption[], p: FlowParams): Brief {
  const nm = (c: string) => net.nodes.find((n) => n.node === c)?.name ?? c;
  const r = simulate(net, ds, p);
  const title = scenarioTitle(net, ds);
  const lost = r.totalShortfallKt;
  const hit = r.regions.filter((g) => g.shortfallKt > 0);
  const safe = r.regions.filter((g) => g.shortfallKt === 0).map((g) => g.name);
  const f0 = firstShort(r);

  // sensitivity: the same scenario with one assumption changed at a time
  const run = (label: string, ds2: Disruption[], p2: FlowParams): SensitivityRow => {
    const x = simulate(net, ds2, p2);
    const w = x.regions.find((g) => g.shortfallKt > 0);
    return { case: label, shortfallKt: x.totalShortfallKt, shortfallPct: pct(x.totalShortfallKt, x.totalDemandKt), firstShortDay: firstShort(x), worstRegion: w ? `${w.name} ${w.shortfallPct}%` : "none" };
  };
  const use = p.stockDays.use ?? 0;
  const rows: SensitivityRow[] = [run("As set", ds, p)];
  rows.push(run(`Users hold twice the stock (${use * 2} days)`, ds, { ...p, stockDays: { ...p.stockDays, use: use * 2 } }));
  rows.push(run(`Users hold half the stock (${Math.round(use / 2)} days)`, ds, { ...p, stockDays: { ...p.stockDays, use: Math.round(use / 2) } }));
  rows.push(run("No spare capacity elsewhere", ds, { ...p, sparePct: 0 }));
  rows.push(run(`More spare capacity (${Math.max(25, p.sparePct * 2)}%), on line in ${Math.round(p.rampDays / 2)} days`, ds, { ...p, sparePct: Math.max(25, p.sparePct * 2), rampDays: Math.max(1, Math.round(p.rampDays / 2)) }));
  if (ds.some((d) => !d.durationDays) && p.days > 90) rows.push(run("The cut lasts 90 days, not the whole run", ds.map((d) => ({ ...d, durationDays: d.durationDays || 90 })), p));
  if (ds.some((d) => d.pct > 50)) rows.push(run("Half the cut", ds.map((d) => ({ ...d, pct: Math.max(1, Math.round(d.pct / 2)) })), p));
  if (p.days < 365) rows.push(run("A one-year run", ds, { ...p, days: 365 }));

  // key judgement (templated from the numbers)
  const kj: string[] = [];
  if (lost <= 0) {
    kj.push(`Under these assumptions the scenario is absorbed over ${r.days} days: stocks${r.spareUsedKt > 0 ? " and spare capacity elsewhere" : ""} cover the gap and no region runs short.`);
    const down = r.stages.filter((x) => x.pct < 99.5 && x.stage !== "feed" && x.stage !== "use");
    if (down.length) kj.push(`The cut is real upstream: ${down.map((x) => `${stageName(x.stage)} runs at ${x.pct}% of normal (${r1(x.normalKt - x.deliveredKt)} kt less)`).join("; ")}. Buyers are protected only by drawing down stocks along the chain${r.spareUsedKt > 0 ? ` and by ${r.spareUsedKt} kt from spare capacity` : ""}, which would leave the chain with thin stocks for any second shock.`);
    const tip = rows.slice(1).find((x) => x.shortfallKt > 0);
    kj.push(tip ? `That rests on the assumptions: "${tip.case.toLowerCase()}" produces a shortfall of ${tip.shortfallKt} kt (${tip.worstRegion} short at worst).` : "None of the sensitivity cases below produces a shortfall either.");
  } else {
    const top = hit[0];
    const worstPct = [...hit].sort((a, b) => b.shortfallPct - a.shortfallPct)[0];
    kj.push(`If ${title}, ${pct(lost, r.totalDemandKt)}% of world demand for magnet rare earths goes unmet over ${r.days} days (${lost} kt of ${r.totalDemandKt} kt). The first shortage comes on about day ${f0}, once stocks and shipments in transit run out.`);
    kj.push(`Largest shortfall: ${top.name} (${top.shortfallKt} kt, ${top.shortfallPct}% of its demand)${worstPct.node !== top.node ? `; hardest hit relative to its needs: ${worstPct.name} (${worstPct.shortfallPct}%)` : ""}. ${hit.length} of ${r.regions.length} regions run short${safe.length ? `; not short: ${safe.join(", ")}` : ""}.`);
    if (r.spareUsedKt > 0 || r.withheldKt > 0) kj.push(`Spare capacity elsewhere adds ${r.spareUsedKt} kt, ${pct(r.spareUsedKt, r.spareUsedKt + lost)}% of what is needed to close the gap${r.withheldKt > 0 ? `, against ${r.withheldKt} kt of exports held back` : ""}.`);
  }

  // what drives the answer
  const drivers: string[] = [];
  const base = rows[0];
  for (const x of rows.slice(1)) {
    const dk = r1(x.shortfallKt - base.shortfallKt);
    const dd = x.firstShortDay !== null && base.firstShortDay !== null ? x.firstShortDay - base.firstShortDay : null;
    const parts: string[] = [];
    if (Math.abs(dk) >= 0.1) parts.push(`shortfall ${dk > 0 ? "+" : ""}${dk} kt`);
    if (dd) parts.push(`first shortage ${dd > 0 ? `${dd} days later` : `${-dd} days earlier`}`);
    if (x.firstShortDay === null && base.firstShortDay !== null) parts.push("no shortage at all");
    if (x.firstShortDay !== null && base.firstShortDay === null) parts.push(`a shortage from day ${x.firstShortDay}`);
    if (parts.length) drivers.push(`${x.case}: ${parts.join(", ")}.`);
  }
  if (!drivers.length) drivers.push("None of the changed assumptions moves the result materially.");

  // what the model does not know
  const unknowns = [
    "How long a real measure would last, and whether licences would be granted to some buyers (a licensing regime is closer to a partial cut than a ban).",
    "Real stock levels: company and government stockpiles are not published. The stock days used here are assumptions; the sensitivity table shows how much they matter.",
    "Whether spare capacity outside the disrupted country is actually free or already contracted, and how fast it could really ramp up.",
    "Magnets inside finished goods (motors, vehicles, turbines, electronics) are not traced: China's home use includes magnets it later exports inside products.",
  ];
  if (ds.some((d) => (d.country === "MMR" || d.country === "CHN" || d.country === "LAO") && (d.stage === "mine" || d.stage === "refine" || d.stage === "all")))
    unknowns.unshift("The model treats Nd, Pr, Dy and Tb as one basket. Dysprosium and terbium come almost entirely from China and Myanmar-fed ionic clays, so for those elements the shortage would be larger than shown.");
  if (net.year > 2025) unknowns.push(`The ${net.year} network uses IEA base-case supply and an assumed shift of magnet making to plants announced outside China; if those plants are late, the result moves towards the 2025 picture.`);
  unknowns.push("Prices, demand cuts and substitution (e.g. ferrite or rare-earth-free motors) are not modelled; in practice they would reduce the shortfall over time.");

  const assumptions = [
    `Network year ${net.year}${net.year === 2025 ? " (IEA base year)" : " (IEA base case)"}; unit: ${net.unit}.`,
    `Stocks held: ${Object.entries(p.stockDays).map(([k, v]) => `${v} days at ${stageName(k)}`).join(", ")}.`,
    `Cross-border shipments take ${p.lagDays} days. Producers outside the disruption can add ${p.sparePct}% of their output, reached after ${p.rampDays} days, sent to the buyers who are short.`,
    `Run length ${r.days} days. Shortfall by end use uses IEA ${net.year <= 2025 ? "2025" : net.year} sector shares (the same in every region): ${r.sectors.map((s) => `${s.sector} ${s.shortfallKt} kt`).join("; ")}.`,
  ];
  const method = [
    "Mining and refining by country: IEA Global Critical Minerals Outlook 2026. Routes: home supply first, then 2022-24 CEPII BACI trade shares (gross trade for refined oxides and metals). Magnet-making shares by country are an Interzona assumption (China about 90% in 2025).",
    "Each simulated day every plant makes what its stock allows, ships in its normal shares, and a cut withholds the affected flows; regions consume from stock and record a shortfall when it runs out.",
    "Scenario arithmetic on recorded data and stated assumptions. It is not a forecast of events, volumes or prices, and not a probability that the scenario happens.",
  ];
  return { title, scenario: describeScenario(ds, nm), keyJudgement: kj, result: r, sensitivity: rows, drivers, unknowns, assumptions, method };
}

function describeScenario(ds: Disruption[], nm: (c: string) => string): string[] {
  return ds.map((d) => `${nm(d.country)} ${d.kind === "export_cut" ? "withholds" : "loses"} ${d.pct}% of its ${d.kind === "export_cut" ? "cross-border shipments" : "output"} at the ${d.stage === "all" ? "every" : stageName(d.stage)} stage, from day ${d.startDay ?? 0}${d.durationDays ? ` for ${d.durationDays} days` : " to the end of the run"}${d.exempt?.length ? `; exempt buyers: ${d.exempt.map(nm).join(", ")}` : ""}${d.kind === "export_cut" ? "; home use continues" : ""}.`);
}
