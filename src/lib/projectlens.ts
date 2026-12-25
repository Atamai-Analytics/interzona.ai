// Project lens (/tools/projects, Decision Lab phase 2): development and exploration projects ranked by the study's own NPV and by risk-adjusted views.
//   npv        post-tax NPV of the latest study, in US$m
//   ev         p x NPV - S
//   breakeven  S / NPV: the chance of success needed just to recover S (lowest first)
//   ratio      NPV / initial capex
// p (chance the project reaches production on the study's terms) and S (money spent before the build decision) are the reader's assumptions. The starting
// values of p for scoping studies and FS come from core.study_track_record (see TRACK); the rest are placeholders. NPV is already net of initial capex, so capex is never subtracted again. Pure code: no database, only raw facts come in.

export type Stage = "scoping" | "pfs" | "fs" | "other";
export const STAGES: { key: Stage; label: string; long: string }[] = [
  { key: "scoping", label: "Scoping", long: "scoping study or PEA" },
  { key: "pfs", label: "PFS", long: "pre-feasibility study" },
  { key: "fs", label: "FS", long: "feasibility study" },
  { key: "other", label: "Other", long: "other or type not stated" },
];

/** One project as read from the database (text fields as stored). */
export type RawStudy = {
  project_id: number; project: string; company: string | null; status: string; commodity: string | null; country: string | null; study_date: string | null;
  npv_posttax: string | null; npv_pretax: string | null; npv_unlabelled: string | null; irr_posttax: string | null; initial_capex: string | null; price_case: string | null;
  notes: string | null; title: string | null; doc_type: string | null; source_url: string | null; npv_detail: string | null; total_capex: string | null;
};
/** An amount in millions of its own currency, with its US$m value and the exchange rate used (null when it was in US$ already). */
export type Money = { usd: number; orig: number; cur: string; fx: { rate: number; month: string } | null };
export type LensProject = {
  id: number; name: string; company: string | null; status: string; mineral: string; country: string | null; date: string | null; stage: Stage; rate: number | null;
  npv: Money; capex: Money | null; /** All phases, and for some studies sustaining capital too. */ total: Money | null; irr: string | null; price: string | null; detail: string | null; notes: string[]; title: string | null; url: string | null;
};
export type Excluded = { id: number; name: string; reason: string };
/** Monthly average rates per US$, by currency, oldest first. */
export type Fx = Record<string, { month: string; rate: number }[]>;

const UNITS: Record<string, [string, number]> = { "US$M": ["USD", 1], "US$B": ["USD", 1000], "A$M": ["AUD", 1], "A$B": ["AUD", 1000], "C$M": ["CAD", 1], "C$B": ["CAD", 1000], "EUR M": ["EUR", 1], "GBP M": ["GBP", 1], "ZAR M": ["ZAR", 1], MSEK: ["SEK", 1] };
export const CURRENCIES = ["AUD", "CAD", "EUR", "GBP", "ZAR", "SEK"];
export const SIGN: Record<string, string> = { USD: "US$", AUD: "A$", CAD: "C$", EUR: "€", GBP: "£", ZAR: "R", SEK: "SEK " };

/** "1859 US$M" or "2.87 A$B" -> millions and currency; null when the text is not a plain amount in a known unit. */
export function parseMoney(t: string | null): { orig: number; cur: string } | null {
  const m = /^\s*(-?[\d,]+(?:\.\d+)?)\s+(.+?)\s*$/.exec(t ?? ""), u = m && UNITS[m[2]];
  return m && u ? { orig: +(+m[1].replace(/,/g, "") * u[1]).toFixed(6), cur: u[0] } : null;
}
/** "fs_npv_posttax_8pct: 1859 US$M (study base case)" or "fs_npv_posttax: 507 A$M at 7.5%" -> amount and discount rate. */
export function parseNpv(t: string | null): { orig: number; cur: string; rate: number | null } | null {
  const m = /^fs_npv\w*?(?:_(\d+(?:_\d+)?)pct)?(?:_real)?:\s*(.+?)(?: at (\d+(?:\.\d+)?)%)?(?: \(study base case\))?$/.exec(t ?? ""), a = m && parseMoney(m[2]);
  return m && a ? { ...a, rate: m[1] ? +m[1].replace("_", ".") : m[3] ? +m[3] : null } : null;
}
/** The rate when only the wording gives it: "at a discount rate of 18.47%" or "NPV US$2,070M at 15%". */
export const rateInText = (t: string | null): number | null => { const m = /(?:discount rate of|NPV [A-Z$]+[\d,.]+M at) (\d+(?:\.\d+)?)%/i.exec(t ?? ""); return m ? +m[1] : null; };
/** US$ value at the average rate of the study's month, or the last month before it that we hold. */
export function toUsd(a: { orig: number; cur: string }, date: string | null, fx: Fx): Money | null {
  if (a.cur === "USD") return { ...a, usd: a.orig, fx: null };
  if (!date) return null;
  const r = (fx[a.cur] ?? []).filter((x) => x.month <= date.slice(0, 7)).at(-1);
  return r ? { ...a, usd: a.orig / r.rate, fx: r } : null;
}

const kinds = (t: string | null) => {
  const x = (t ?? "").replace(/preliminary feasibility|pre-?\s?feasibility/gi, "PFS"), out = new Set<Stage>();
  if (/\b(PEA|scoping|preliminary economic assessment|initial assessment)\b/i.test(x)) out.add("scoping");
  if (/\bPFS\b/i.test(x)) out.add("pfs");
  if (/\b(e?DFS|BFS|FSU?|feasibility)\b/i.test(x)) out.add("fs");
  return out;
};
/** Study type from the library's document type and title. The type decides, except that a plain "Feasibility Study" type gives way to a PFS title. */
export function stageOf(docType: string | null, title: string | null): Stage {
  const a = kinds(docType), b = kinds(title), top = (s: Set<Stage>): Stage => (s.has("fs") ? "fs" : s.has("pfs") ? "pfs" : s.has("scoping") ? "scoping" : "other");
  if (!a.size) return top(b);
  return top(a) === "fs" && !a.has("pfs") && top(b) === "pfs" ? "pfs" : top(a);
}
/** The mineral as recorded; graphite projects often have none recorded, so they are recognised by name. */
export const mineralOf = (r: Pick<RawStudy, "commodity" | "project" | "title">) => (r.commodity ? MINERALS[r.commodity] ?? r.commodity : /graphite|anode/i.test(`${r.project} ${r.title ?? ""}`) ? "Graphite" : "Not recorded");
const MINERALS: Record<string, string> = { Li: "Lithium", Nb: "Niobium", W: "Tungsten", Co: "Cobalt", Cu: "Copper", Ni: "Nickel", Mn: "Manganese", V: "Vanadium", Au: "Gold", Pd: "Palladium", Pt: "Platinum", REE: "Rare earths", PGE: "Platinum group", Sb: "Antimony", Sn: "Tin", U: "Uranium", Zn: "Zinc", Ag: "Silver", Pb: "Lead" };

/** "24000 US$/t Li2CO3" -> "US$24,000/t Li2CO3". Codes such as EUR stay in front with a space. */
export const priceText = (t: string | null) => t && t.replace(/(\d+(?:\.\d+)?) (US\$|A\$|C\$|EUR|GBP|ZAR|CNY|RMB)\//g, (_, n: string, c: string) => `${c}${c.endsWith("$") ? "" : " "}${(+n).toLocaleString("en-US", { maximumFractionDigits: 6 })}/`);
/** Project notes are written for the chat model: drop its instructions and our document numbers, keep the facts. */
export const cleanNotes = (t: string | null) => (t ?? "").split(" | ").map((n) => n
  .replace(/^([A-Z_]+): /, (_, k: string) => `${k.charAt(0)}${k.slice(1).toLowerCase().replace("_", " ")}: `)
  .replace(/\s*\((?:document|doc) \d+\)/gi, "").replace(/\s*[-–;:,]\s*(?:say (?:so|it is|which)|quote|give the|mention it)\b[^.|]*/gi, "").trim()).filter(Boolean);

export function buildProjects(rows: RawStudy[], fx: Fx): { projects: LensProject[]; excluded: Excluded[] } {
  const projects: LensProject[] = [], excluded: Excluded[] = [];
  for (const r of rows) {
    const out = (reason: string) => excluded.push({ id: r.project_id, name: r.project, reason });
    if (!r.npv_posttax) { out(r.npv_pretax ? "Only a pre-tax NPV" : r.npv_unlabelled ? "Tax basis of the NPV not stated" : "No NPV in the study"); continue; }
    const n = parseNpv(r.npv_posttax);
    if (!n) { out("NPV could not be read"); continue; }
    const npv = toUsd(n, r.study_date, fx);
    if (!npv) { out(`No exchange rate for ${n.cur}`); continue; }
    const c = parseMoney(r.initial_capex), t = parseMoney(r.total_capex);
    projects.push({
      id: r.project_id, name: r.project, company: r.company, status: r.status, mineral: mineralOf(r), country: r.country, date: r.study_date, stage: stageOf(r.doc_type, r.title), rate: n.rate ?? rateInText(r.npv_detail),
      npv: { orig: npv.orig, cur: npv.cur, usd: npv.usd, fx: npv.fx }, capex: c && c.orig > 0 ? toUsd(c, r.study_date, fx) : null, total: t && t.orig > 0 ? toUsd(t, r.study_date, fx) : null, irr: r.irr_posttax, price: priceText(r.price_case), detail: r.npv_detail,
      notes: cleanNotes(r.notes), title: r.title, url: r.source_url && /^https?:\/\//i.test(r.source_url) ? r.source_url : null,
    });
  }
  return { projects, excluded };
}

// ---- the maths -------------------------------------------------------------------------------------------------------------------------------
export const projectEv = (p: number, npv: number, spend: number) => p * npv - spend;
/** Null when NPV <= 0 (no chance is high enough). Above 1 means the spend is never recovered. */
export const breakevenP = (npv: number, spend: number): number | null => (npv > 0 ? spend / npv : null);

export type View = "npv" | "ev" | "breakeven" | "ratio";
export const VIEWS: { key: View; label: string; serves: string }[] = [
  { key: "ev", label: "Expected value", serves: "Someone paying for the work before a build decision: the NPV times your chance of success, less what you spend to get there." },
  { key: "breakeven", label: "Break-even chance", serves: "Someone unsure of the odds: how likely success must be just to recover the early spending. Lowest first." },
  { key: "ratio", label: "NPV per capex dollar", serves: "A builder or lender short of capital: value created for each dollar needed to build." },
  { key: "npv", label: "Headline NPV", serves: "The promoter's view: the study's value if everything goes to plan, whatever the chance of that." },
];
/** p by study type (0-1). S = fixed US$m + a share of initial capex. per: one project's own p (0-1) and S (US$m). */
export type Own = { p: number | null; s: number | null };
export type LensState = { view: View; p: Record<Stage, number>; fixed: number; share: number; per: Record<number, Own>; mineral: string; rate: string; stage: string; since: string };
/** Outcomes by 24 Dec 2026 of copper-bearing projects whose study results were filed with the SEC in 2005-2015 (core.study_track_record: a fixed pilot
 *  sample, so held here rather than queried). built = reached production; ten = within ten years; low/high = 95% Wilson interval. */
export const TRACK = { scoping: { n: 22, built: 4, ten: 4, low: 0.07, high: 0.39 }, fs: { n: 25, built: 10, ten: 7, low: 0.23, high: 0.59 } };
const p0 = (v: number) => `${Math.round(v * 100)}%`;
/** 4 of 22 = 18%, 10 of 25 = 40%. PFS had 9 projects, too few for odds, so it stays a guess between the two. Other or unstated types take the lower one. */
export const START_P: Record<Stage, number> = { scoping: 0.18, pfs: 0.25, fs: 0.4, other: 0.18 }, START_FIXED = 20, START_SHARE = 0.03;
const from = (k: "scoping" | "fs") => `${TRACK[k].built} of ${TRACK[k].n}, range ${p0(TRACK[k].low)} to ${p0(TRACK[k].high)}`;
export const ODDS_SOURCE = "Interzona study track record (24 December 2026), from SEC filings and public reports on 45 copper-bearing projects";
export const ODDS_NOTE = `Starting chances for scoping studies (${p0(START_P.scoping)}: ${from("scoping")}) and FS (${p0(START_P.fs)}: ${from("fs")}) are the share of past copper-bearing projects that reached production after such a study. PFS (${p0(START_P.pfs)}), Other (${p0(START_P.other)}) and the early spending are placeholders with no source.`;
export const startState = (): LensState => ({ view: "ev", p: { ...START_P }, fixed: START_FIXED, share: START_SHARE, per: {}, mineral: "", rate: "", stage: "", since: "" });

export const chanceOf = (st: LensState, r: LensProject) => st.per[r.id]?.p ?? st.p[r.stage];
/** Null when the spend depends on capex and the study gives none. */
export function spendOf(st: LensState, r: LensProject): number | null {
  const own = st.per[r.id]?.s;
  if (own !== null && own !== undefined) return own;
  return st.share === 0 ? st.fixed : r.capex ? st.fixed + st.share * r.capex.usd : null;
}
export function viewValue(r: LensProject, st: LensState): number | null {
  if (st.view === "npv") return r.npv.usd;
  if (st.view === "ratio") return r.capex ? r.npv.usd / r.capex.usd : null;
  const s = spendOf(st, r);
  if (s === null) return null;
  return st.view === "ev" ? projectEv(chanceOf(st, r), r.npv.usd, s) : breakevenP(r.npv.usd, s);
}
export const rateKey = (r: LensProject) => (r.rate === null ? "none" : String(r.rate));
export const filterProjects = (rows: LensProject[], st: LensState) => rows.filter((r) =>
  (!st.mineral || r.mineral === st.mineral) && (!st.rate || rateKey(r) === st.rate) && (!st.stage || r.stage === st.stage) && (!st.since || (r.date ?? "") >= st.since));

export type LensRow = { row: LensProject; value: number | null; rank: number | null; tied: boolean; npvRank: number; /** Places higher (+) or lower (-) than on headline NPV. */ change: number | null };
/** Ranked rows, best first; projects without the figures for this view come last, unranked. Both ranks are within the filtered list. */
export function lensRows(all: LensProject[], st: LensState): LensRow[] {
  const rows = filterProjects(all, st), low = st.view === "breakeven", vals = rows.map((r) => viewValue(r, st));
  const better = (a: number, b: number) => (low ? a < b : a > b);
  return rows.map((row, i): LensRow => {
    const value = vals[i], npvRank = 1 + rows.filter((x) => x.npv.usd > row.npv.usd).length;
    if (value === null) return { row, value, rank: null, tied: false, npvRank, change: null };
    const rank = 1 + vals.filter((v) => v !== null && better(v, value)).length;
    return { row, value, rank, tied: vals.filter((v) => v === value).length > 1, npvRank, change: npvRank - rank };
  }).sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.npvRank - b.npvRank);
}

// ---- wording ----------------------------------------------------------------------------------------------------------------------------------
export function money(v: number, sign = "US$"): string {
  const a = Math.abs(v), t = a >= 1000 ? `${(a / 1000).toFixed(a >= 9995 ? 1 : 2)}bn` : `${a >= 99.95 || a === 0 ? a.toFixed(0) : a.toFixed(1)}m`;
  return `${v < 0 ? "-" : ""}${sign}${t}`;
}
export function viewText(v: number | null, view: View): string {
  if (v === null) return "–";
  if (view === "breakeven") return v > 1 ? "over 100%" : `${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%`;
  return view === "ratio" ? v.toFixed(2) : money(v);
}
export const rateText = (r: number | null) => (r === null ? "not recorded" : `${r}%`);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function lensStatements(all: LensProject[], st: LensState): string[] {
  const lr = lensRows(all, st), hit = lr.filter((x) => x.rank !== null), out: string[] = [];
  if (!lr.length) return ["No project matches these filters."];
  const v = VIEWS.find((x) => x.key === st.view)!, name = st.view === "ratio" ? v.label : v.label.charAt(0).toLowerCase() + v.label.slice(1);
  if (hit.length) out.push(`${st.view === "breakeven" ? "Lowest" : "Highest"} by ${name}: ${hit.slice(0, 3).map((x) => `${x.row.name.replace(/ \(.*\)$/, "")} (${viewText(x.value, st.view)}${st.view === "npv" ? "" : `; ${x.rank === x.npvRank ? "same rank" : `rank ${x.npvRank}`} on NPV`})`).join(", ")}.`);
  if (st.view === "ev" && hit.length) {
    const neg = hit.filter((x) => x.value! < 0).length;
    out.push(`On your assumptions ${neg ? `${neg} of ${hit.length}` : `none of the ${hit.length}`} projects ${neg === 1 ? "has" : "have"} an expected value below zero.`);
    if (new Set(hit.map((x) => chanceOf(st, x.row))).size === 1 && lr.length > 1) out.push("Every project has the same chance of success, so the order stays close to headline NPV. Set different chances by study type or for one project to see it move.");
  }
  if (st.view === "breakeven" && hit.length > 1 && new Set(hit.map((x) => spendOf(st, x.row))).size === 1) out.push("Every project has the same early spending, so the order is the same as headline NPV.");
  const rates = [...new Set(lr.map((x) => x.row.rate))];
  if (rates.length > 1) {
    const n = rates.filter((x): x is number => x !== null).sort((a, b) => a - b), none = lr.filter((x) => x.row.rate === null).length;
    out.push(`Discount rates here ${n.length > 1 ? `run from ${n[0]}% to ${n.at(-1)}%` : `are ${n[0]}%`}${none ? `, and ${count(none, "study does", "studies do")} not have one recorded` : ""}. A lower rate gives a higher NPV, so pick one rate to compare like with like.`);
  }
  const miss = lr.length - hit.length;
  if (miss) out.push(`${count(miss, "project")} listed last without a rank: ${st.view === "breakeven" ? "no initial capex in the study, or an NPV of zero or less" : "the study gives no initial capex"}.`);
  const conv = lr.filter((x) => x.row.npv.fx || x.row.capex?.fx).length;
  if (conv) out.push(`${count(conv, "project")} converted to US dollars at the exchange rate of the study's month. The original figure is shown under each.`);
  return out;
}
export const excludedGroups = (ex: Excluded[]) => [...ex.reduce((m, e) => m.set(e.reason, [...(m.get(e.reason) ?? []), e]), new Map<string, Excluded[]>())].sort((a, b) => b[1].length - a[1].length);

export const LENS_LIMITS = [
  "The chance of success and the early spending are your assumptions, and you can change them all.",
  `The starting chances for scoping studies and FS come from the ${ODDS_SOURCE}. The sample is small, mostly Canadian companies, and covers studies announced from 2005 to 2015, so for other minerals it is only a rough guide.`,
  `Those chances count production at any time up to December 2026. Within ten years of the study, ${TRACK.fs.ten} of the ${TRACK.fs.n} FS projects had produced (${p0(TRACK.fs.ten / TRACK.fs.n)}). Some mines were built to a different design or at a much higher cost than the study, so reaching production does not mean earning the study's NPV.`,
  "NPV is each study's own post-tax figure and already nets off the cost of building, so capex is not subtracted again.",
  "Studies use their own price cases, currencies, dates and tax regimes. An old study at a high price can outrank a recent one at a low price, so read the price case on each row.",
  "Initial capex often covers only the first phase while the NPV covers every phase. That flatters NPV per capex dollar: open a row to see the total capital where the study gives it.",
  "Where a study gives NPVs at several discount rates, one is used: its base case if marked, otherwise normally the 8% figure. It may not be the study's own headline.",
  "Some projects are already being built. Money already spent there is gone whatever happens next, so count only what is still to be spent.",
  "NPV is for the whole project, not one owner's share, unless the study says otherwise. This is a scenario tool, not a forecast or investment advice.",
];

// ---- page address: v=view, p=scoping:pfs:fs:other, s=fixed:share, o=project:p:s,... (blank = not set), m/r/t/y = filters --------------------------
const inP = (x: number) => Number.isFinite(x) && x >= 0 && x <= 1, inS = (x: number) => Number.isFinite(x) && x >= 0 && x <= 100000;
export function writeLens(p: URLSearchParams, st: LensState) {
  const d = startState(), put = (k: string, v: string, def: string) => (v === def ? p.delete(k) : p.set(k, v)), ps = (s: LensState) => STAGES.map((x) => s.p[x.key]).join(":");
  put("v", st.view, d.view); put("p", ps(st), ps(d)); put("s", `${st.fixed}:${st.share}`, `${d.fixed}:${d.share}`);
  put("o", Object.entries(st.per).map(([id, a]) => `${id}:${a.p ?? ""}:${a.s ?? ""}`).join(","), "");
  put("m", st.mineral, ""); put("r", st.rate, ""); put("t", st.stage, ""); put("y", st.since, "");
}
export function readLens(p: URLSearchParams): LensState {
  const st = startState(), n = (t: string | undefined) => (t === undefined || !t.trim() ? NaN : +t);
  st.view = VIEWS.find((v) => v.key === p.get("v"))?.key ?? st.view;
  const ps = (p.get("p") ?? "").split(":").map(n);
  if (ps.length === 4 && ps.every(inP)) STAGES.forEach((x, i) => (st.p[x.key] = ps[i]));
  const s = (p.get("s") ?? "").split(":").map(n);
  if (s.length === 2 && inS(s[0]) && inP(s[1])) { st.fixed = s[0]; st.share = s[1]; }
  for (const x of (p.get("o") ?? "").split(",").slice(0, 200)) {
    const [id, a, b] = x.split(":"), own: Own = { p: inP(n(a)) ? n(a) : null, s: inS(n(b)) ? n(b) : null };
    if (/^\d{1,7}$/.test(id) && (own.p !== null || own.s !== null)) st.per[+id] = own;
  }
  st.mineral = (p.get("m") ?? "").slice(0, 40);
  if (/^(none|\d{1,2}(\.\d+)?)$/.test(p.get("r") ?? "")) st.rate = p.get("r")!;
  if (STAGES.some((x) => x.key === p.get("t"))) st.stage = p.get("t")!;
  if (/^20\d\d$/.test(p.get("y") ?? "")) st.since = p.get("y")!;
  return st;
}
