// Real examples for the Decision Lab "How it works" boxes. The supply and project examples are worked out from the live rows by the tools' own code, and
// return null when the data no longer supports the lesson (the box then says so). The exploration and strategy cases are fixed text: each fact was checked
// against the source named under it on 24 Dec 2026, so re-check the strategy cases when those export measures change.
import { controlledUsd, startState as supplyStart, writeLens as writeSupply } from "./supplylens.ts";
import { breakevenP, money, spendOf, startState as projectStart, viewText, writeLens as writeProject, type LensProject } from "./projectlens.ts";
import { pct, portfolio, START as EXPLORE, writeInputs as writeExplore } from "./explore.ts";
import type { ExpRow } from "./exposure.ts";

export type Real = { title: string; intro: string; steps: string[]; lesson: string; table?: { head: string[]; rows: string[][] }; note?: string; sources: string[]; href?: string; link?: string };
export type RealTool = "supply" | "projects" | "explore" | "games";
/** The tools whose example needs live data, from /api/lab-examples. */
export const LIVE: RealTool[] = ["supply", "projects"];

export function realSupply(rows: ExpRow[]): Real | null {
  const pd = rows.find((r) => r.importer === "USA" && r.mineral === "palladium" && r.stage.startsWith("refined"));
  const mag = rows.find((r) => r.importer === "USA" && r.mineral === "rare_earths" && r.stage === "magnets");
  if (!pd || !mag || !pd.controlled_suppliers || mag.top_supplier !== "CHN" || !mag.measures_2025) return null;
  const big = controlledUsd(pd, "2025"), small = controlledUsd(mag, "2025");
  if (!(small > 0) || big / small < 1.5 || big / small > 50) return null;
  const times = big / small, m = Math.floor(times) + 1, st = { ...supplyStart(), lens: "loss" as const };
  st.per = { [mag.stage_id]: { ...st.all, m } };
  return {
    title: "Real example: palladium and rare-earth magnets in the United States",
    intro: "Imports are yearly averages for 2022 to 2024. Restrictions are those in force in 2024 plus the 2025 measures, and they include export licensing as well as bans.",
    steps: [
      `Palladium metal: ${money(pd.imports_usd_m)} a year, ${Math.round(pd.controlled_share_2025_pct)}% from suppliers that restrict exports (${pd.controlled_suppliers.replace(/ \(ban\/quota\)/g, "").replace(/; /g, ", ")}). That is ${money(big)}.`,
      `Rare-earth magnets: ${money(mag.imports_usd_m)} a year, ${Math.round(mag.controlled_share_2025_pct)}% from China, which began licensing exports in April 2025. That is ${money(small)}.`,
      `So palladium has ${times.toFixed(1)} times as much money at stake.`,
      `Suppose both face the same chance of a cut, neither can be replaced, and a missing dollar of palladium costs only that dollar. Magnets become the larger expected loss once each missing dollar of them costs the economy more than US$${times.toFixed(2)}.`,
    ],
    lesson: "The size of the import bill is not the size of the risk. After China's April 2025 controls, some carmakers had to cut output or shut production lines for a time because they could not get magnets.",
    sources: ["Imports: CEPII BACI (202601)", "Restrictions: OECD Inventory of Export Restrictions (2024), and MOFCOM/GAC announcement No. 18 (April 2025)", "Carmakers: IEA, Global Critical Minerals Outlook 2026"],
    href: `/tools/exposure?${(() => { const q = new URLSearchParams({ c: "USA", b: "2025" }); writeSupply(q, st); return q; })()}`,
    link: `Open the United States with an assumed US$${m} lost per missing dollar of magnets`,
  };
}

const VICUNA = 3669, CASCABEL = 3677;
const month = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const STUDY = { scoping: "Scoping study", pfs: "Pre-feasibility study", fs: "Feasibility study", other: "Other study" };
export function realProjects(list: LensProject[]): Real | null {
  const a = list.find((x) => x.id === VICUNA), b = list.find((x) => x.id === CASCABEL), st = projectStart();
  if (!a?.capex || !b?.capex || !a.date || !b.date || !a.price || !b.price || a.rate === null || a.rate !== b.rate) return null;
  const sa = spendOf(st, a)!, sb = spendOf(st, b)!, ra = a.npv.usd / a.capex.usd, rb = b.npv.usd / b.capex.usd;
  if (!(b.npv.usd > 0 && a.npv.usd > b.npv.usd && rb > ra && sa > sb)) return null;
  // Same chance p for both: p*Na - Sa > p*Nb - Sb once p > (Sa - Sb) / (Na - Nb).
  const even = (sa - sb) / (a.npv.usd - b.npv.usd), both = a.total && b.total;
  const q = new URLSearchParams(); writeProject(q, { ...st, view: "ratio", mineral: a.mineral === b.mineral ? a.mineral : "", rate: String(a.rate) });
  return {
    title: "Real example: two South American copper projects",
    intro: `Vicuña (${a.country ?? "Argentina"}) and Cascabel (${b.country ?? "Ecuador"}), from each project's latest published study.`,
    steps: [
      `On headline value, Vicuña is worth ${(a.npv.usd / b.npv.usd).toFixed(1)} times as much.`,
      `Per dollar of initial building cost, Cascabel returns more: ${viewText(rb, "ratio")} against ${viewText(ra, "ratio")}.`,
      ...(both ? [`Counting the full cost over all phases gives ${viewText(b.npv.usd / b.total!.usd, "ratio")} against ${viewText(a.npv.usd / a.total!.usd, "ratio")}.`] : []),
      `If you gave both the same chance of production, Vicuña would have the higher expected value at any chance above ${viewText(even, "breakeven")}. That uses the tool's starting guess for early spending: ${money(st.fixed)} plus ${pct(st.share)} of the building cost.`,
    ],
    table: { head: ["", "Vicuña", "Cascabel"], rows: [
      ["Study", `${STUDY[a.stage]}, ${month(a.date)}`, `${STUDY[b.stage]}, ${month(b.date)}`], ["Price assumed", a.price, b.price], [`NPV at ${a.rate}%, after tax`, money(a.npv.usd), money(b.npv.usd)],
      ["Initial building cost", money(a.capex.usd), money(b.capex.usd)], ...(both ? [["Cost over all phases", money(a.total!.usd), money(b.total!.usd)]] : []),
      ["NPV per capex dollar", viewText(ra, "ratio"), viewText(rb, "ratio")], ["Break-even chance", viewText(breakevenP(a.npv.usd, sa), "breakeven"), viewText(breakevenP(b.npv.usd, sb), "breakeven")]] },
    lesson: "A backer who can fund only one mine and one with limited capital could rank these two in opposite orders, from the same published figures.",
    note: "The studies differ in date, detail and metal prices, so this is not a like-for-like valuation. We found no published chance of either project being built, so none is shown.",
    sources: [a.title, b.title].filter((t): t is string => !!t),
    href: `/tools/projects?${q}`, link: "Open copper projects ranked by NPV per capex dollar",
  };
}

const one = { ...EXPLORE, p: 0.01, n: 100, rho: 0 }, rare = { ...one, p: 0.001 };
const exploreReal: Real = {
  title: "Real examples: the odds, a discovery and a miss",
  intro: "A 2020 study repeats a rule of thumb from geologists and mining engineers: perhaps one mine for every 100 to 1,000 exploration projects.",
  steps: [
    `At 1 in 100, a set of 100 unrelated projects still has a ${pct(portfolio(one).failAlone)} chance of producing no mine at all. At 1 in 1,000, that is ${pct(portfolio(rare).failAlone)}.`,
    "Survey first: at Wheeler River in Saskatchewan, Canada, ground geophysical surveys that began in 2004 picked out the drilling target that led to the Phoenix uranium discovery in 2008.",
    "A miss: at Nevada Packard in the United States, a shallow silver deposit was already known and the company looked for more at depth. It drilled 11 deep holes in late 1996, did more mapping and sampling, then drilled 12 more in 1997. None found deep mineralisation.",
  ],
  lesson: "Extra work can point to a discovery, as at Wheeler River, or still end in dry holes, as at Nevada Packard. Two cases cannot tell you how reliable surveys are.",
  note: "The rule of thumb counts mines, not discoveries. We found no published figures for how often surveys are right, so those inputs stay as your assumptions.",
  sources: ["Odds: Ericsson and others (2020), Mineral Economics, doi 10.1007/s13563-020-00233-4", "Wheeler River: Denison Mines, NI 43-101 technical report (June 2023)", "Nevada Packard: Coeur Mining, NI 43-101 technical report for Rochester (December 2020)"],
  href: `/tools/explore?${(() => { const q = new URLSearchParams(); writeExplore(q, one); return q; })()}`, link: "Open the tool with 100 targets at 1 in 100 (the other inputs are placeholders)",
};

const gamesReal: Real = {
  title: "Real examples: gallium and cobalt",
  intro: "Two export contests, as they stood on 24 December 2026.",
  steps: [
    "China and the United States: China began controlling gallium exports in August 2023 and banned them to the United States in December 2024. In November 2025 it suspended the ban for a year, and in November 2026 it extended the pause to 27 January 2027. The ban is paused, not repealed.",
    "In this game, both sides giving way is never stable, because either would gain by pushing alone. A truce like this one needs something the game leaves out, such as repeated dealings or a deal on other issues.",
    "DR Congo and cobalt: it stopped exports in February 2025 and moved to quotas that October. Cobalt prices rose by about 120% in 2025, largely because of these limits. On 30 November 2026 it stopped exports again, and the regulator was reported to blame falling prices and oversupply.",
  ],
  lesson: "Restricting exports can pay for a dominant supplier, but the gain may not last. Real contests are also played more than once, unlike this game.",
  note: "We found no published figures for what winning or a conflict is worth to these governments, so we give no prize or cost for them.",
  sources: ["Gallium: USGS, Mineral Commodity Summaries 2026; the extension: Voice of America, 26 November 2026", "Cobalt prices and 2025 measures: IEA, Global Critical Minerals Outlook 2026", "Cobalt halt: ARECOMS notice 2026/004 of 23 November 2026, as reported by cop.cd and Skillings"],
};
export const REAL: Partial<Record<RealTool, Real>> = { explore: exploreReal, games: gamesReal };
