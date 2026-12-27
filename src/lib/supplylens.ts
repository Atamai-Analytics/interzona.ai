// Supply lens on the country exposure page: the same importer's mineral stages ranked by different payoffs, so the reader can see whose question
// each ranking answers. Pure code (no database) over the rows of markets.country_exposure; only raw facts are stored, every lens is computed here.
//   score       the exposure index (dependence, whatever the size of the import)
//   controlled  US$ of imports from suppliers with export restrictions
//   ban         US$ of imports from suppliers with an export ban or quota
//   loss        controlled US$ x q x (1 - s) x m, all three being the reader's assumptions (nothing in the database supplies them)
// The 2025 list (build_country_exposure.py, RECENT) adds licensing plus the DR Congo cobalt ban, which the OECD inventory already counts as a ban
// in 2024, so ban/quota dollars are the same in both views. If a new ban is added there, the table needs a 2025 ban share as well.
import { scoreOf, usd, type Basis, type ExpRow } from "./exposure.ts";

export type Lens = "score" | "controlled" | "ban" | "loss";
export const LENSES: { key: Lens; label: string; serves: string }[] = [
  { key: "controlled", label: "Controlled dollars", serves: "Importers and traders: how much of the import bill comes from suppliers that restrict exports." },
  { key: "ban", label: "Ban or quota dollars", serves: "Near-term disruption: how much comes from suppliers with a ban or quota on the product." },
  { key: "loss", label: "Expected loss", serves: "Scenario planning: controlled dollars weighted by your own assumptions." },
  { key: "score", label: "Exposure score", serves: "Dependence for its own sake: restrictions and supplier concentration, whatever the size of the import." },
];
/** q: chance the controlled supply is cut; s: share replaceable in time (both 0-1); m: value lost per dollar of missing input (1 = import bill only). */
export type Assume = { q: number; s: number; m: number };
export const START: Assume = { q: 0.1, s: 0, m: 1 };
export type LensState = { lens: Lens; all: Assume; per: Record<number, Assume> };
export const startState = (): LensState => ({ lens: "controlled", all: { ...START }, per: {} });

export const expectedLoss = (importsUsdM: number, controlledShare: number, { q, s, m }: Assume) => importsUsdM * controlledShare * q * (1 - s) * m;
export const controlledUsd = (r: ExpRow, b: Basis) => (r.imports_usd_m * (b === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct)) / 100;
export const banUsd = (r: ExpRow) => (r.imports_usd_m * r.ban_quota_share_pct) / 100;
export const assumeOf = (st: LensState, r: ExpRow) => st.per[r.stage_id] ?? st.all;

export function lensValue(r: ExpRow, st: LensState, b: Basis): number {
  if (st.lens === "score") return scoreOf(r, b);
  if (st.lens === "controlled") return controlledUsd(r, b);
  if (st.lens === "ban") return banUsd(r);
  return expectedLoss(r.imports_usd_m, (b === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct) / 100, assumeOf(st, r));
}

export type LensRow = {
  row: ExpRow; value: number; other: number;
  /** Rank under the lens; null when the value is zero, because dozens of stages would otherwise share one meaningless rank. */
  rank: number | null; tied: boolean;
  scoreRank: number;
  /** Places gained against the exposure score (positive = higher under the lens). */
  change: number | null;
};
const ranker = (v: number[]) => (x: number) => 1 + v.filter((y) => y > x).length;

export function lensRows(rows: ExpRow[], st: LensState, b: Basis): LensRow[] {
  const vals = rows.map((r) => lensValue(r, st, b)), rank = ranker(vals), sRank = ranker(rows.map((r) => scoreOf(r, b)));
  const o: Basis = b === "2025" ? "2024" : "2025";
  return rows.map((row, i) => {
    const value = vals[i], scoreRank = sRank(scoreOf(row, b)), rk = value > 0 ? rank(value) : null;
    return { row, value, other: lensValue(row, st, o), rank: rk, tied: rk !== null && vals.filter((v) => v === value).length > 1, scoreRank, change: rk === null ? null : scoreRank - rk };
  }).sort((x, y) => y.value - x.value || x.scoreRank - y.scoreRank || y.row.imports_usd_m - x.row.imports_usd_m);
}

const nm = (r: ExpRow) => `${r.mineral_label.replace(/ \(.*\)$/, "").toLowerCase()} (${r.stage.replace(" / metal", "")})`;
export const lensText = (v: number, lens: Lens) => (lens === "score" ? String(v) : v === 0 ? "none" : v < 0.1 ? "under US$0.1m" : usd(v));

export function lensStatements(importerName: string, rows: ExpRow[], st: LensState, b: Basis): string[] {
  const out: string[] = [], lr = lensRows(rows, st, b), hit = lr.filter((x) => x.rank !== null);
  const label = LENSES.find((l) => l.key === st.lens)!.label.toLowerCase();
  if (!hit.length) return [`${importerName} has no imports counted under this lens.`];
  out.push(`Highest by ${label} for ${importerName}: ${hit.slice(0, 3).map((x) => `${nm(x.row)}: ${lensText(x.value, st.lens)}${st.lens === "score" ? "" : " a year"}; ${x.scoreRank === x.rank ? "same rank" : `rank ${x.scoreRank}`} on the exposure score`).join("; ")}.`);
  if (st.lens !== "score") {
    const total = hit.reduce((a, x) => a + x.value, 0);
    out.push(`${hit.length} of ${rows.length} mineral stages count under this lens, ${lensText(total, st.lens)} a year in all.`);
  }
  if (st.lens === "controlled") {
    const up = rows.map((r) => ({ r, d: controlledUsd(r, "2025") - controlledUsd(r, "2024") })).filter((x) => x.d >= 0.05).sort((x, y) => y.d - x.d).slice(0, 3);
    if (up.length) out.push(`2025 measures raise: ${up.map(({ r }) => `${nm(r)} from ${lensText(controlledUsd(r, "2024"), "controlled")} to ${lensText(controlledUsd(r, "2025"), "controlled")}`).join("; ")}.`);
  }
  if (st.lens === "loss" && !rows.some((r) => st.per[r.stage_id])) out.push("The same assumptions apply to every mineral, so the order is the same as for controlled dollars. Change them for single minerals in the table to see the order move.");
  return out;
}

// ---- sourced figures shown beside the assumptions (never fed into them) ----------------------------------------------------------------------
// US: USGS economic vulnerability (EV, 0-1, data year 2018). EU: end-of-life recycling input rate (%, 2023 CRM assessment, 2016-2020 data).
// Both exist per mineral, not per stage; rare earths are several elements, so they show as a range.
export type RefKind = "us_vulnerability" | "eu_recycling";
export type RefValue = { mineral: string; name: string; value: number };
export type Refs = { kind: RefKind; values: RefValue[] };
export const REF_INFO: Record<RefKind, { head: string; csv: string; title: string; note: string; credit: string }> = {
  us_vulnerability: {
    head: "US vuln.", csv: "USGS economic vulnerability (0-1, 2018)", title: "USGS economic vulnerability of US manufacturing to a loss of the mineral, 0-1 (data year 2018)",
    note: "US vuln.: USGS economic vulnerability, 0 to 1, data year 2018. It says how hard a loss of the mineral would hit US manufacturers, so a high value is a reason to set a higher value lost per dollar. It is one figure per mineral, not per stage, and it is not a multiplier.",
    credit: "Nassar, N.T., and Fortier, S.M., 2025, Data for assessment of mineral commodity supply risk 2018: U.S. Geological Survey data release, doi:10.5066/P17VZTQR (public domain)",
  },
  eu_recycling: {
    head: "EU recycl.", csv: "EU end-of-life recycling input rate (%, 2016-2020 data)", title: "Share of EU demand met from recycled end-of-life products (2023 EU assessment, 2016-2020 data)",
    note: "EU recycl.: the share of EU demand already met from recycled products (2023 EU assessment, 2016-2020 data). It is supply that exists today, not spare capacity, so it does not show how much of a cut could be replaced. It is one figure per mineral, not per stage.",
    credit: "European Commission, Raw Materials Information System (2023 CRM assessment indicators)",
  },
};
/** Text for one mineral, or null when the source has no figure (never shown as zero). */
export function refText(refs: Refs | null, mineral: string): { text: string; detail: string } | null {
  const v = (refs?.values ?? []).filter((x) => x.mineral === mineral);
  if (!refs || !v.length) return null;
  const f = (x: number) => (refs.kind === "us_vulnerability" ? x.toFixed(2) : `${Math.round(x)}%`), lo = f(Math.min(...v.map((x) => x.value))), hi = f(Math.max(...v.map((x) => x.value)));
  return { text: lo === hi ? lo : `${lo.replace("%", "")}–${hi}`, detail: v.map((x) => `${x.name} ${f(x.value)}`).join(", ") };
}

export const LENS_LIMITS = [
  "A dollar ranking understates minerals with a small import bill and a large industry behind them, such as rare earths. The exposure score does the opposite: it ignores size.",
  "Controlled dollars count imports from suppliers that restrict the product in some way, including licensing. They are not imports that were stopped.",
  "Expected loss uses only your assumptions. The starting values are placeholders with no source. This is a scenario tool, not a forecast or investment advice.",
];

// ---- page address: v=lens, a=q:s:m for all minerals, o=stage:q:s:m,... for single ones ------------------------------------------------------
const ok = (a: Assume) => [a.q, a.s, a.m].every(Number.isFinite) && a.q >= 0 && a.q <= 1 && a.s >= 0 && a.s <= 1 && a.m >= 0 && a.m <= 1000;
const pack = (a: Assume) => `${a.q}:${a.s}:${a.m}`;
const unpack = (p: string[]): Assume | null => { if (p.length !== 3 || p.some((x) => !x.trim())) return null; const a = { q: +p[0], s: +p[1], m: +p[2] }; return ok(a) ? a : null; };
export function writeLens(p: URLSearchParams, st: LensState | null) {
  for (const k of ["v", "a", "o"]) p.delete(k);
  if (!st) return;
  p.set("v", st.lens);
  if (st.lens !== "loss") return;
  p.set("a", pack(st.all));
  const o = Object.entries(st.per).map(([id, a]) => `${id}:${pack(a)}`).join(",");
  if (o) p.set("o", o);
}
export function readLens(p: URLSearchParams): LensState | null {
  const lens = LENSES.find((l) => l.key === p.get("v"))?.key;
  if (!lens) return null;
  const st = startState(); st.lens = lens;
  st.all = unpack((p.get("a") ?? "").split(":")) ?? st.all;
  for (const x of (p.get("o") ?? "").split(",").slice(0, 100)) {
    const [id, ...rest] = x.split(":"), a = unpack(rest);
    if (/^\d{1,6}$/.test(id) && a) st.per[+id] = a;
  }
  return st;
}
