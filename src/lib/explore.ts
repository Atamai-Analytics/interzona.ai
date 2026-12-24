// Explore or wait (/tools/explore, Decision Lab phase 3): is a survey worth its cost before drilling a target, and how likely is it that a whole set of
// targets fails? Pure code. Every input is the reader's assumption; nothing comes from the database. Maths as in the Decision Lab brief, section 9.
//   p     chance the target is a discovery          v     value of a discovery BEFORE drilling cost (unlike the project lens, whose NPV is net of capex)
//   d     drilling cost of one target               k     cost of the survey
//   sens  chance the survey flags a real discovery  fpr   chance it flags a barren target

// ---- normal distribution (absolute error below 1e-12 over the range used) ----------------------------------------------------------------------
export const normPdf = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
export function normCdf(z: number): number {
  if (z < -8.5) return 0;
  if (z > 8.5) return 1;
  let term = z, sum = z;
  for (let i = 3; Math.abs(term) > 1e-17 * Math.abs(sum) && i < 400; i += 2) { term *= (z * z) / i; sum += term; }
  return Math.min(1, Math.max(0, 0.5 + sum * normPdf(z)));
}
/** Inverse by bisection: plenty fast for one call per chart. 0 < p < 1. */
export function normInv(p: number): number {
  let lo = -8.5, hi = 8.5;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (normCdf(m) < p) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

// ---- one target ---------------------------------------------------------------------------------------------------------------------------------
export function surveyValue(p: number, v: number, d: number, sens: number, fpr: number) {
  const ev0 = Math.max(0, p * v - d), pPos = sens * p + fpr * (1 - p);
  const postPos = pPos > 0 ? (sens * p) / pPos : 0, postNeg = pPos < 1 ? ((1 - sens) * p) / (1 - pPos) : 0;
  const ev1 = pPos * Math.max(0, postPos * v - d) + (1 - pPos) * Math.max(0, postNeg * v - d);
  return { ev0, ev1, voi: ev1 - ev0, pPos, postPos, postNeg };
}
export type Inputs = { p: number; v: number; d: number; k: number; sens: number; fpr: number; n: number; rho: number; risk: number; passed: boolean };
export const START: Inputs = { p: 0.05, v: 100, d: 4, k: 1, sens: 0.8, fpr: 0.2, n: 10, rho: 0.3, risk: 0.2, passed: false };
export type Choice = "survey" | "drill" | "walk";
/** Average result of each choice (US$m) and the best one; a tie goes to the cheaper, simpler choice. */
export function choices(x: Inputs) {
  const s = surveyValue(x.p, x.v, x.d, x.sens, x.fpr), drill = x.p * x.v - x.d, survey = s.ev1 - x.k, eps = 1e-9;
  const best: Choice = survey > Math.max(0, drill) + eps ? "survey" : drill > eps ? "drill" : "walk";
  return { ...s, drill, survey, best };
}
/** The span of p where surveying first beats both drilling at once and walking away; null when there is none. Needs an informative survey (sens > fpr). */
export function surveySpan(x: Inputs): { from: number; to: number } | null {
  if (x.sens <= x.fpr) return null;
  const a = x.sens * x.v - x.d * (x.sens - x.fpr), b = x.d * (x.sens - x.fpr) + (1 - x.sens) * x.v;
  if (a <= 0) return null;
  const from = Math.max(0, (x.k + x.d * x.fpr) / a), top = x.d * (1 - x.fpr) - x.k, to = b > 0 ? Math.min(1, top / b) : top > 0 ? 1 : 0;
  return from < to ? { from, to } : null;
}

// ---- a set of targets ---------------------------------------------------------------------------------------------------------------------------
/** P(all n fail) for n = 0..nMax: one-factor Gaussian copula, 0 <= rho < 1. rho links the targets' underlying geology, not their yes/no results. */
export function ruinCurve(p: number, nMax: number, rho = 0, steps = 4000): number[] {
  const ns = Array.from({ length: nMax + 1 }, (_, i) => i);
  if (p <= 0) return ns.map(() => 1);
  if (p >= 1) return ns.map((n) => (n === 0 ? 1 : 0));
  if (rho === 0) return ns.map((n) => (1 - p) ** n);
  const a = normInv(p), h = 16 / steps, out = new Array(nMax + 1).fill(0);
  for (let i = 0; i <= steps; i++) {
    const z = -8 + i * h, fail = 1 - normCdf((a + Math.sqrt(rho) * z) / Math.sqrt(1 - rho));
    let w = (i === 0 || i === steps ? 0.5 : 1) * normPdf(z) * h;
    for (let n = 0; n <= nMax && w > 0; n++) { out[n] += w; w *= fail; }
  }
  return out;
}
export const ruin = (p: number, n: number, rho = 0) => ruinCurve(p, n, rho)[n];

export const N_MAX = 200;
export function portfolio(x: Inputs) {
  const s = surveyValue(x.p, x.v, x.d, x.sens, x.fpr), chance = x.passed ? s.postPos : x.p;
  const linked = ruinCurve(chance, N_MAX, x.rho, 2000), alone = ruinCurve(chance, N_MAX, 0), need = (c: number[]) => { const i = c.findIndex((v) => v <= x.risk + 1e-12); return i < 0 ? null : i; };
  /** Targets to survey, on average, to find n that pass. */
  const screened = x.passed && s.pPos > 0 ? x.n / s.pPos : null;
  const cost = x.n * x.d + (screened ?? 0) * x.k;
  return { chance, linked, alone, fail: linked[x.n], failAlone: alone[x.n], need: need(linked), needAlone: need(alone), screened, cost, mean: x.n * chance * x.v - cost };
}

// ---- wording ------------------------------------------------------------------------------------------------------------------------------------
export const usdm = (v: number) => { const a = Math.abs(v), t = a >= 1000 ? `${(a / 1000).toFixed(2)}bn` : `${a >= 100 ? a.toFixed(0) : +a.toFixed(a < 1 ? 2 : 1)}m`; return `${v < 0 && t !== "0m" ? "-" : ""}US$${t}`; };
export const pct = (v: number) => (v <= 0 ? "0%" : v < 0.001 ? "under 0.1%" : v > 0.999 && v < 1 ? "over 99.9%" : `${+(v * 100).toFixed(v < 0.1 || v > 0.99 ? 1 : 0)}%`);
export const CHOICE: Record<Choice, string> = { survey: "Survey first", drill: "Drill now", walk: "Walk away" };

export function targetStatements(x: Inputs): string[] {
  const c = choices(x), out: string[] = [], span = surveySpan(x);
  const other = Math.max(0, c.drill);
  if (c.best === "survey") out.push(`Surveying first is worth ${usdm(c.survey)} on average, ${usdm(c.survey - other)} more than ${c.drill > 0 ? "drilling now" : "walking away"}.`);
  else if (c.best === "drill") out.push(`Drilling now is worth ${usdm(c.drill)} on average. Surveying first is worth ${c.survey < c.drill - 1e-9 ? `${usdm(c.drill - c.survey)} less` : "the same"}.`);
  else out.push(`On average drilling now ${c.drill < -1e-9 ? `loses ${usdm(-c.drill)}` : "only breaks even"}, and surveying first ${c.survey < -1e-9 ? `loses ${usdm(-c.survey)}` : "does no better"}.`);
  out.push(c.voi > 1e-9 ? `The survey is worth paying for up to ${usdm(c.voi)}. You entered ${usdm(x.k)}.` : "The survey is worth nothing here, because no result would change what you do.");
  if (x.p > 0 && x.p < 1 && c.pPos > 0 && c.pPos < 1) out.push(`A positive survey moves the chance of a discovery from ${pct(x.p)} to ${pct(c.postPos)}; a negative one moves it to ${pct(c.postNeg)}. ${pct(c.pPos)} of targets like this would come back positive.`);
  if (x.v > x.d) out.push(`Drilling without a survey breaks even at a ${pct(x.d / x.v)} chance of a discovery.${span ? ` Surveying first is the best choice between ${pct(span.from)} and ${pct(span.to)}.` : ""}`);
  else out.push("A discovery is worth no more than the drilling, so no chance of success makes this target pay.");
  if (x.sens <= x.fpr) out.push("This survey flags barren targets at least as often as real ones, so a positive result is no encouragement.");
  return out;
}
export function portfolioStatements(x: Inputs): string[] {
  const f = portfolio(x), out: string[] = [], t = `${x.n} ${x.n === 1 ? "target" : "targets"}`;
  out.push(`Chance that ${x.n === 1 ? "the target fails" : `all ${t} fail`}: ${pct(f.fail)}.${pct(f.fail) !== pct(f.failAlone) ? ` If the targets were unrelated it would be ${pct(f.failAlone)}.` : ""}`);
  const goal = `To bring that down to ${pct(x.risk)} you would need`;
  out.push(f.need === null ? `${goal} more than ${N_MAX} targets.` : `${goal} ${f.need} ${f.need === 1 ? "target" : "targets"}${x.rho > 0 && f.needAlone !== null && f.needAlone !== f.need ? `, against ${f.needAlone} if they were unrelated` : ""}.`);
  if (f.screened !== null) out.push(`Finding ${t} that pass means surveying about ${Math.ceil(f.screened - 1e-9)} on average.`);
  out.push(`Drilling ${t}${f.screened !== null ? ", with those surveys," : ""} costs ${usdm(f.cost)} and ${f.mean < -1e-9 ? "loses" : "makes"} ${usdm(Math.abs(f.mean))} on average after costs.${f.cost > x.v ? " One discovery would not pay for the whole programme." : ""}`);
  return out;
}
export const LIMITS = [
  "Every number here is your assumption. The starting values are placeholders with no source.",
  "Value of a discovery is before drilling cost. It is not the NPV used in the project lens, which is already net of building the mine.",
  "Averages hide the spread: a single target usually fails even when the average is positive.",
  "The link between targets describes shared geology, such as one belt or one model being right or wrong. It is not the correlation between their results, and there is no sourced value for it here.",
  "Targets in a set are treated as equally good, and all are drilled whatever the first ones show. In practice early results would change the plan.",
  "This is a scenario tool, not a forecast or investment advice.",
];

// ---- page address: only values that differ from the start ------------------------------------------------------------------------------------------
type Key = Exclude<keyof Inputs, "passed">;
export const BOUNDS: Record<Key, [number, number]> = { p: [0, 1], v: [0, 100000], d: [0, 10000], k: [0, 10000], sens: [0, 1], fpr: [0, 1], n: [1, N_MAX], rho: [0, 0.95], risk: [0.001, 1] };
export function writeInputs(q: URLSearchParams, x: Inputs) {
  for (const k of Object.keys(BOUNDS) as Key[]) if (x[k] === START[k]) q.delete(k); else q.set(k, String(x[k]));
  if (x.passed) q.set("t", "passed"); else q.delete("t");
}
export function readInputs(q: URLSearchParams): Inputs {
  const x = { ...START };
  for (const k of Object.keys(BOUNDS) as Key[]) {
    const t = q.get(k), v = t?.trim() ? +t : NaN;
    if (Number.isFinite(v) && v >= BOUNDS[k][0] && v <= BOUNDS[k][1] && (k !== "n" || Number.isInteger(v))) x[k] = v;
  }
  x.passed = q.get("t") === "passed";
  return x;
}
