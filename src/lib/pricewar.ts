// Price-war test (/tools/price-war): which projects still earn their study's required return if the market price falls to a level the reader picks, what
// guaranteed price would keep the others alive, and how sure a developer must be that the guarantee will be honoured. Pure code: no database.
//
//   value(p)   = study NPV - slope x (study price - p), never worse than losing the initial capital (a mine that cannot cover its costs stops)
//   slope      = SHARE x yearly output x annuity(study's discount rate, life); for the studies in OWN, the slope between the study's own price cases
//   break-even = the price where value is zero, i.e. the project only just earns the study's discount rate; never below running cost plus the initial
//                capital spread over the output (before tax and delays, so a true minimum), which steepens the slope where the study gives a running cost
//   confidence = p* solving p* x value(guarantee) + (1 - p*) x value(market) = 0: the developer's side of the buyer-developer coordination game
//                (build and be paid the guarantee, build and be left with the market price, or do not build = 0)
// Everything else (by-product prices, costs, tax rules) stays as in the study.

export type Product = "copper" | "carbonate" | "hydroxide" | "spodumene" | "graphite";
export const PRODUCTS: { key: Product; mineral: string; label: string; unit: string; step: number; max: number; qty: string }[] = [
  { key: "copper", mineral: "Copper", label: "Copper", unit: "US$/lb", step: 0.05, max: 10, qty: "Mlb" },
  { key: "carbonate", mineral: "Lithium", label: "Lithium carbonate", unit: "US$/t", step: 250, max: 60000, qty: "Mt" },
  { key: "hydroxide", mineral: "Lithium", label: "Lithium hydroxide", unit: "US$/t", step: 250, max: 60000, qty: "Mt" },
  { key: "spodumene", mineral: "Lithium", label: "Spodumene concentrate (6% basis)", unit: "US$/t", step: 25, max: 6000, qty: "Mt" },
  { key: "graphite", mineral: "Graphite", label: "Graphite concentrate", unit: "US$/t", step: 25, max: 5000, qty: "Mt" },
];
export const infoOf = (p: Product) => PRODUCTS.find((x) => x.key === p)!;

/** Share of each lost dollar of sales that comes off the project's value (the rest is lower tax and royalties, and the wait before sales start): the median of
 *  the tests in OWN. LOW and HIGH bracket six of the seven; the seventh, Salar de Arizaro, is 0.93. tests/pricewar.test.ts recomputes all three. */
export const SHARE = 0.587, SHARE_LOW = 0.5, SHARE_HIGH = 0.65;
/** A second price case published in the study itself: [price in the product's unit, post-tax NPV in US$M at the base discount rate]. Lower prices are used
 *  where there is a choice, because this tool looks at falling prices. Sources: the NPV and price facts of each study in docs.extracted_facts. */
export const OWN: Record<number, { document: string; price: number; npv: number }> = {
  3681: { document: "Copper World 2026", price: 4.5, npv: 663 },
  3673: { document: "Costa Fuego 2025", price: 3.9, npv: 786 },
  3669: { document: "Vicuña 2026", price: 3.75, npv: 5300 },
  3854: { document: "Thacker Pass 2024", price: 18000, npv: 3400 },
  3860: { document: "McDermitt 2024 (stated break-even)", price: 14600, npv: 0 },
  3853: { document: "Salar de Arizaro 2024", price: 27940, npv: 2256 },
  3798: { document: "Okanjande 2023 (stated break-even)", price: 976.9, npv: 0 },
};
/** Studies read by hand whose stored figures cannot be used as they stand. */
const SKIP: Record<number, string> = {
  3847: "Also sells petalite, so lithium concentrate alone does not explain its value",
  3858: "The study's own output figures conflict",
  3414: "A plant that buys its feed: the feed gets cheaper too when prices fall",
  270: "A plant that buys its feed: the feed gets cheaper too when prices fall",
  719: "The study's own price figures conflict",
};

export type Fact = { t: "price" | "output" | "life" | "c1" | "aisc"; v: number; u: string };
export type RawProject = {
  project_id: number; project: string; company: string | null; status: string; commodity: string | null; country: string | null; study_date: string | null; title: string | null; source_url: string | null;
  npv_posttax: string | null; irr_posttax: string | null; initial_capex: string | null; facts: Fact[] | null;
};
export type Fx = Record<string, { month: string; rate: number }[]>;
export type Project = {
  id: number; name: string; company: string | null; status: string; working: boolean; country: string | null; date: string | null; title: string | null; url: string | null; irr: string | null;
  product: Product; price: number; /** Yearly output in the product's qty unit, so that output x price is US$M. */ output: number; npv: number; rate: number; life: number; capex: number | null; /** Running cost per unit (C1, or all-in sustaining cost if that is all the study gives). */ cost: number | null;
  /** US$M of value per unit of price: central, and the low and high ends. */ slope: number; slopeLow: number; slopeHigh: number; own: string | null;
};
export type Excluded = { id: number; name: string; mineral: string; reason: string };

export const LB_PER_T = 2204.62, ST_PER_T = 1.10231;
export const CURRENCIES = ["AUD", "CAD", "EUR", "GBP"];
const MONEY: Record<string, [string, number]> = { "US$M": ["USD", 1], "US$B": ["USD", 1000], "A$M": ["AUD", 1], "A$B": ["AUD", 1000], "C$M": ["CAD", 1], "C$B": ["CAD", 1000], "EUR M": ["EUR", 1], "GBP M": ["GBP", 1] };
/** "474 A$M" -> US$M at the study month's average rate, or the last month before it that we hold; null when it cannot be read. */
export function usdM(t: string | null, date: string | null, fx: Fx): number | null {
  const m = /^\s*(-?[\d,]+(?:\.\d+)?)\s+(.+?)\s*$/.exec(t ?? ""), u = m && MONEY[m[2]];
  if (!m || !u) return null;
  const x = +m[1].replace(/,/g, "") * u[1];
  if (u[0] === "USD") return x;
  const r = date ? (fx[u[0]] ?? []).filter((y) => y.month <= date.slice(0, 7)).at(-1) : undefined;
  return r ? x / r.rate : null;
}
/** "fs_npv_posttax_8pct: 1859 US$M (study base case)" or "fs_npv_posttax: 1504 US$M at 6%" -> amount text and discount rate. */
export function parseNpv(t: string | null): { amount: string; rate: number | null } | null {
  const m = /^fs_npv\w*?(?:_(\d+(?:_\d+)?)pct)?(?:_real)?:\s*(.+?)(?: at (\d+(?:\.\d+)?)%)?(?: \(study base case\))?$/.exec(t ?? "");
  return m ? { amount: m[2], rate: m[1] ? +m[1].replace("_", ".") : m[3] ? +m[3] : null } : null;
}
export const annuity = (ratePct: number, years: number) => (ratePct > 0 ? (1 - (1 + ratePct / 100) ** -years) / (ratePct / 100) : years);

type Part = { product: Product; value: number };
/** A price or cost fact in the product's unit; spodumene concentrate is put on a 6% Li2O basis in proportion to its grade. */
export function readPrice(f: Pick<Fact, "v" | "u">): Part | null {
  if (f.u === "US$/lb Cu") return { product: "copper", value: f.v };
  if (f.u === "US$/t Cu") return { product: "copper", value: f.v / LB_PER_T };
  if (/^US\$\/t (Li2CO3|LCE)$/.test(f.u)) return { product: "carbonate", value: f.v };
  if (f.u === "US$/t LiOH") return { product: "hydroxide", value: f.v };
  const s = /^US\$\/t SC(\d(?:\.\d)?)$/.exec(f.u);
  if (s) return { product: "spodumene", value: (f.v * 6) / +s[1] };
  if (f.u === "US$/t concentrate") return { product: "graphite", value: f.v };
  if (f.u === "US$/st concentrate") return { product: "graphite", value: f.v * ST_PER_T };
  return null;
}
/** Yearly output so that output x price = US$M: million lb of copper, or million tonnes. */
export function readOutput(f: Pick<Fact, "v" | "u">): Part | null {
  if (/^kt Cu( cathode)? per year$/.test(f.u)) return { product: "copper", value: (f.v * LB_PER_T) / 1000 };
  if (/^Mlb (payable )?Cu( cathode)? per year$/.test(f.u)) return { product: "copper", value: f.v };
  if (f.u === "billion lb Cu per year") return { product: "copper", value: f.v * 1000 };
  const m = /^(k?)tpa (Li2CO3|LCE|LiOH|concentrate|SC(\d(?:\.\d)?))$/.exec(f.u);
  if (!m) return null;
  const mt = f.v / (m[1] ? 1e3 : 1e6);
  if (m[3]) return { product: "spodumene", value: (mt * +m[3]) / 6 };
  return { product: m[2] === "LiOH" ? "hydroxide" : m[2] === "concentrate" ? "graphite" : "carbonate", value: mt };
}
const mineralOf = (r: RawProject) => {
  if (r.commodity === "Cu") return "Copper";
  const u = (r.facts ?? []).map((f) => f.u).join(" ");
  if (r.commodity === "Li" || /Li2|LiOH|SC\d|LCE/.test(u)) return "Lithium";
  return /graphite|anode|\bAAM\b|balama/i.test(`${r.project} ${r.title ?? ""}`) ? "Graphite" : null;
};
/** By-product facts that copper studies list next to copper; their prices stay as in the study. */
const BYPRODUCT = /\b(Au|Ag|Mo)\b/;

/** The study's running cost in the product's unit and US dollars, if it gives exactly one. */
function costOf(facts: Fact[], t: "c1" | "aisc", product: Product, date: string | null, fx: Fx): number | null {
  const all = facts.filter((f) => f.t === t).map((f) => {
    const usd = f.u.startsWith("A$") ? usdM(`${f.v} A$M`, date, fx) : f.v;
    return usd === null ? null : readPrice({ v: usd, u: f.u.replace(/^A\$/, "US$") });
  }).filter((c) => c?.product === product);
  return all.length === 1 ? all[0]!.value : null;
}

export function buildProjects(rows: RawProject[], fx: Fx): { projects: Project[]; excluded: Excluded[] } {
  const projects: Project[] = [], excluded: Excluded[] = [];
  for (const r of rows) {
    const mineral = mineralOf(r);
    if (!mineral) continue;
    const out = (reason: string) => excluded.push({ id: r.project_id, name: r.project, mineral, reason });
    const facts = r.facts ?? [], main = (t: Fact["t"]) => facts.filter((f) => f.t === t && !(mineral === "Copper" && BYPRODUCT.test(f.u)));
    const prices = main("price"), outputs = main("output"), life = facts.find((f) => f.t === "life")?.v ?? null;
    if (SKIP[r.project_id]) { out(SKIP[r.project_id]); continue; }
    const n = parseNpv(r.npv_posttax);
    if (!n) { out("No after-tax value in the latest study"); continue; }
    if (n.rate === null) { out("The study's discount rate is not recorded"); continue; }
    if (!prices.length || !outputs.length || !life) { out(`No ${[!prices.length && "price", !outputs.length && "yearly output", !life && "mine life"].filter(Boolean).join(" or ")} recorded for the latest study`); continue; }
    if (prices.length > 1 || outputs.length > 1) { out("Sells several main products (planned for version 2)"); continue; }
    const p = readPrice(prices[0]), q = readOutput(outputs[0]);
    if (!p && !q) { out(`Its product is not covered here (${outputs[0].u})`); continue; }
    if (!p || !q || p.product !== q.product) { out(`Price and output are not for the same product (${prices[0].u}; ${outputs[0].u})`); continue; }
    const npv = usdM(n.amount, r.study_date, fx);
    if (npv === null) { out("The value could not be converted to US dollars"); continue; }
    if (npv <= 0) { out("Already worth less than zero at the study's own price"); continue; }
    const perDollar = q.value * annuity(n.rate, life), own = OWN[r.project_id], ownSlope = own ? (npv - own.npv) / (p.value - own.price) : null;
    const working = r.status === "PRODUCER", capex = usdM(r.initial_capex, r.study_date, fx);
    const cost = costOf(facts, "c1", p.product, r.study_date, fx) ?? costOf(facts, "aisc", p.product, r.study_date, fx);
    const floor = cost === null ? 0 : cost + (working ? 0 : (capex ?? 0) / perDollar), steepest = floor < p.value ? npv / (p.value - floor) : Infinity;
    const slope = ownSlope ?? Math.max(SHARE * perDollar, steepest);
    // Value cannot fall by more than the lost sales themselves: if it must, the stored output or price does not explain the study's value.
    if (p.value - npv / slope <= 0 || slope > perDollar) { out("The price and output recorded do not explain the study's value (other products or a later expansion)"); continue; }
    projects.push({
      id: r.project_id, name: r.project, company: r.company, status: r.status, working, country: r.country, date: r.study_date, title: r.title, url: r.source_url, irr: r.irr_posttax,
      product: p.product, price: p.value, output: q.value, npv, rate: n.rate, life, capex, cost,
      slope, slopeLow: ownSlope ? slope * 0.9 : Math.max(SHARE_LOW * perDollar, steepest), slopeHigh: ownSlope ? slope * 1.1 : Math.max(SHARE_HIGH * perDollar, slope), own: own?.document ?? null,
    });
  }
  return { projects, excluded };
}

/** Value in US$M if the project is built and sells at price p for its whole life. */
export function valueAt(x: Project, p: number): number {
  const v = x.npv - x.slope * (x.price - p);
  return x.capex !== null && !x.working ? Math.max(v, -x.capex) : v;
}
export const breakEven = (x: Project) => x.price - x.npv / x.slope;
/** Lowest and highest break-even price, from the high and low ends of the slope. */
export const breakEvenRange = (x: Project): [number, number] => [Math.max(0, x.price - x.npv / x.slopeLow), x.price - x.npv / x.slopeHigh];

export type State = "above" | "close" | "under";
export function stateAt(x: Project, p: number): State {
  const [lo, hi] = breakEvenRange(x);
  return p >= hi ? "above" : p < lo ? "under" : "close";
}
export type Confidence = { kind: "none" } | { kind: "never" } | { kind: "share"; value: number };
/** How sure the developer must be that the buyer honours the guarantee before building beats not building. */
export function confidenceNeeded(x: Project, market: number, guarantee: number): Confidence {
  const low = valueAt(x, market), high = valueAt(x, Math.max(market, guarantee));
  if (low >= 0) return { kind: "none" };
  if (high <= 0) return { kind: "never" };
  return { kind: "share", value: -low / (high - low) };
}
/** What honouring the guarantee costs the buyer in one year of full output, US$M. */
export const yearlyCost = (x: Project, market: number, guarantee: number) => Math.max(0, guarantee - market) * x.output;

/** Totals over projects not yet working. "Rescued" means loss-making at the market price and at or above break-even at the guarantee. */
export function summarise(projects: Project[], market: number, guarantee: number) {
  const open = projects.filter((x) => !x.working), count = (p: number) => ({ above: 0, close: 0, under: 0, ...Object.fromEntries((["above", "close", "under"] as State[]).map((s) => [s, open.filter((x) => stateAt(x, p) === s).length])) });
  const rescued = open.filter((x) => valueAt(x, market) < 0 && valueAt(x, Math.max(market, guarantee)) >= 0);
  return { total: open.length, market: count(market), guarantee: count(Math.max(market, guarantee)), rescued, cost: rescued.reduce((s, x) => s + yearlyCost(x, market, guarantee), 0) };
}
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : 0; };
/** Opening position: the guarantee is the middle price the studies assume; the market is a quarter below it, or the recent price if that is lower. */
export function startPrices(projects: Project[], product: Product, recent: number | null): { market: number; guarantee: number } {
  const i = infoOf(product), mid = median(projects.map((x) => x.price)), snap = (v: number) => +(Math.round(v / i.step) * i.step).toFixed(2);
  return { market: snap(Math.min(recent ?? Infinity, 0.75 * mid)), guarantee: snap(mid) };
}
