// Real examples for the Decision Lab "How it works" boxes. Facts are sourced; the assumptions (`assume`) are Interzona's own illustrative numbers, shown as
// such with the reason for each, except where `assumeNote` says otherwise (the project odds). The supply and project examples are worked out from the live rows by the tools' own code, and return null when the data no
// longer supports the lesson (the box then says so). The exploration and strategy facts are fixed text, checked against the sources named on 24 Dec 2026, so
// re-check the strategy cases when those export measures change.
import { controlledUsd, expectedLoss, startState as supplyStart, writeLens as writeSupply, type Assume } from "./supplylens.ts";
import { money, ODDS_SOURCE, projectEv, spendOf, TRACK, startState as projectStart, viewText, writeLens as writeProject, type LensProject } from "./projectlens.ts";
import { choices, pct, portfolio, START as EXPLORE, usdm, writeInputs as writeExplore } from "./explore.ts";
import { num, START as GAMES, twoPlayer, twoPlayerStatements, writeInputs as writeGames } from "./games.ts";
import type { ExpRow } from "./exposure.ts";

export type Table = { head: string[]; rows: string[][] };
export type Link = { href: string; link: string };
export type Real = { title: string; intro: string; table?: Table; /** Replaces the usual line saying the numbers are only illustrative. */ assumeNote?: string; assume: Table; why: string[]; steps: string[]; lesson: string; note?: string; sources: string[]; links: Link[] };
export type RealTool = "supply" | "projects" | "explore" | "games";
const url = (path: string, fill: (q: URLSearchParams) => void, first: Record<string, string> = {}) => { const q = new URLSearchParams(first); fill(q); return `${path}?${q}`; };

const PD: Assume = { q: 0.1, s: 0.3, m: 2 }, MAG: Assume = { q: 0.3, s: 0.1, m: 10 };
export function realSupply(rows: ExpRow[]): Real | null {
  const pd = rows.find((r) => r.importer === "USA" && r.mineral === "palladium" && r.stage.startsWith("refined"));
  const mag = rows.find((r) => r.importer === "USA" && r.mineral === "rare_earths" && r.stage === "magnets");
  if (!pd || !mag || !pd.controlled_suppliers || mag.top_supplier !== "CHN" || !mag.measures_2025) return null;
  const big = controlledUsd(pd, "2025"), small = controlledUsd(mag, "2025");
  const loss = (r: ExpRow, a: Assume) => expectedLoss(r.imports_usd_m, r.controlled_share_2025_pct / 100, a), lp = loss(pd, PD), lm = loss(mag, MAG);
  if (!(small > 0 && big > small && lm > 2 * lp)) return null; // the lesson says the biggest guess can be halved
  const st = { ...supplyStart(), lens: "loss" as const, per: { [pd.stage_id]: PD, [mag.stage_id]: MAG } };
  const sum = (v: number, a: Assume, l: number) => `${money(v)} × ${pct(a.q)} × ${pct(1 - a.s)} lost × ${a.m} = ${money(l)} a year`;
  return {
    title: "Real example: palladium and rare-earth magnets in the United States",
    intro: "Imports are yearly averages for 2022 to 2024. Restrictions are those in force in 2024 plus the 2025 measures, and they include export licensing as well as bans.",
    table: { head: ["", "Palladium", "Magnets"], rows: [
      ["Imports a year", money(pd.imports_usd_m), money(mag.imports_usd_m)],
      ["From suppliers that restrict exports", `${Math.round(pd.controlled_share_2025_pct)}% (${pd.controlled_suppliers.replace(/ \(ban\/quota\)/g, "").replace(/; /g, ", ")})`, `${Math.round(mag.controlled_share_2025_pct)}% (China)`],
      ["Restricted supply", money(big), money(small)]] },
    assume: { head: ["", "Palladium", "Magnets"], rows: [["Chance of a cut in a year", pct(PD.q), pct(MAG.q)], ["Replaceable in time", pct(PD.s), pct(MAG.s)], ["Lost per missing dollar", `US$${PD.m}`, `US$${MAG.m}`]] },
    why: [
      "Chance: higher for magnets because China tightened its controls in April 2025, and some carmakers cut output or stopped lines for a time.",
      "Replaceable: palladium can partly be swapped for platinum in car catalysts. Most US magnet imports come from one country.",
      `Lost per dollar: the IEA estimates that full rare-earth controls would put US$6.5 trillion a year of production outside China at risk, so small inputs hold up large industries. US$${MAG.m} is a far milder guess.`,
    ],
    steps: [
      `Palladium: ${sum(big, PD, lp)}.`, `Magnets: ${sum(small, MAG, lm)}.`,
      `Magnets carry ${(lm / lp).toFixed(1)} times the expected loss on ${pct(small / big)} of the restricted dollars. With the other numbers fixed, they stay ahead as long as each missing dollar costs more than US$${((lp / lm) * MAG.m).toFixed(2)}.`,
    ],
    lesson: "The size of the import bill is not the size of the risk. Here the answer holds even if the biggest guess is cut by more than half.",
    sources: ["Imports: CEPII BACI (202601)", "Restrictions: OECD Inventory of Export Restrictions (2024), and MOFCOM/GAC announcement No. 18 (April 2025)", "Carmakers and production at risk: IEA, Global Critical Minerals Outlook 2026", "Platinum in car catalysts: USGS, Mineral Commodity Summaries 2026"],
    links: [{ href: url("/tools/exposure", (q) => writeSupply(q, st), { c: "USA", b: "2025" }), link: "Open the United States with these numbers" }],
  };
}

const VICUNA = 3669, CASCABEL = 3677;
const month = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const STUDY = { scoping: "Scoping study", pfs: "Pre-feasibility study", fs: "Feasibility study", other: "Other study" };
export function realProjects(list: LensProject[]): Real | null {
  const a = list.find((x) => x.id === VICUNA), b = list.find((x) => x.id === CASCABEL), st = projectStart();
  if (!a?.capex || !b?.capex || !a.date || !b.date || !a.price || !b.price || a.rate === null || a.rate !== b.rate || a.stage !== "scoping" || b.stage !== "pfs") return null;
  const sa = spendOf(st, a)!, sb = spendOf(st, b)!, pa = st.p.scoping, pb = st.p.pfs, { low, high, built, n } = TRACK.scoping;
  const ea = projectEv(pa, a.npv.usd, sa), eb = projectEv(pb, b.npv.usd, sb), level = (eb + sa) / a.npv.usd, bad = projectEv(low, a.npv.usd, sa);
  if (!(b.npv.usd > 0 && a.npv.usd > b.npv.usd && ea > eb && eb > bad)) return null; // the lesson: the order flips inside the range
  return {
    title: "Real example: two South American copper projects",
    intro: `Vicuña (${a.country ?? "Argentina"}) and Cascabel (${b.country ?? "Ecuador"}), from each project's latest published study.`,
    table: { head: ["", "Vicuña", "Cascabel"], rows: [
      ["Study", `${STUDY[a.stage]}, ${month(a.date)}`, `${STUDY[b.stage]}, ${month(b.date)}`], ["Price assumed", a.price, b.price], [`NPV at ${a.rate}%, after tax`, money(a.npv.usd), money(b.npv.usd)],
      ["Initial building cost", money(a.capex.usd), money(b.capex.usd)], ["NPV per capex dollar", viewText(a.npv.usd / a.capex.usd, "ratio"), viewText(b.npv.usd / b.capex.usd, "ratio")]] },
    assumeNote: "The chance for Vicuña comes from our track record of past projects. The other numbers are Interzona's own, for illustration. None is a forecast, and you can change them all in the tool.",
    assume: { head: ["", "Vicuña", "Cascabel"], rows: [["Chance of production", pct(pa), pct(pb)], ["Spent before the build decision", money(sa), money(sb)]] },
    why: [
      `Chance for Vicuña: ${built} of ${n} copper-bearing projects with a scoping study announced in 2005 to 2015 have reached production. With so few projects, the range around that is wide: from ${pct(low)} to ${pct(high)}.`,
      `Chance for Cascabel: a guess. Our sample has only 9 projects with a pre-feasibility study, too few to give odds.`,
      "Both are set only by the type of study. They are not a view on either project.",
      `Early spending: the tool's starting guess, ${money(st.fixed)} plus ${pct(st.share)} of the building cost.`,
    ],
    steps: [
      `Vicuña: ${pct(pa)} × ${money(a.npv.usd)} − ${money(sa)} = ${money(ea)}.`, `Cascabel: ${pct(pb)} × ${money(b.npv.usd)} − ${money(sb)} = ${money(eb)}.`,
      `Vicuña's published value is ${(a.npv.usd / b.npv.usd).toFixed(1)} times as large. Once the odds are counted, its lead shrinks to ${(ea / eb).toFixed(1)} times.`,
      `At ${pct(low)}, the bottom of the range, Vicuña is worth ${money(bad)} and Cascabel leads. The order changes at ${(level * 100).toFixed(1)}%.`,
    ],
    lesson: "Vicuña leads at the middle of the range but not at the bottom. When the answer changes inside the range, the odds are what to look into next, not the published value.",
    note: "The studies differ in date, detail and metal prices, so this is not a like-for-like valuation. We found no published chance of either project being built.",
    sources: [...[a.title, b.title].filter((t): t is string => !!t), `Odds: ${ODDS_SOURCE}`],
    links: [{ href: url("/tools/projects", (q) => writeProject(q, { ...st, mineral: a.mineral === b.mineral ? a.mineral : "", rate: String(a.rate) })), link: "Open copper projects with these odds" }],
  };
}

// Phoenix after-tax NPV of C$1,430m (Denison, June 2023) at the BIS average rate for that month, C$1.3298 per US$.
const phoenix = { ...EXPLORE, p: 0.01, v: Math.round(1430 / 1.3298), d: 8, k: 2, sens: 0.8, fpr: 0.2 }, ph = choices(phoenix), half = choices({ ...phoenix, v: phoenix.v / 2 });
const packard = { ...EXPLORE, p: 0.05, n: 23, rho: 0.3 }, pk = portfolio(packard);
const exploreReal: Real = {
  title: "Real examples: a discovery and a miss",
  intro: "At Wheeler River in Saskatchewan, Canada, ground geophysical surveys that began in 2004 picked out the drilling target that led to the Phoenix uranium discovery in 2008. At Nevada Packard in the United States, a company looked for deep ore below a known shallow silver deposit. It drilled 11 deep holes in late 1996 and 12 more in 1997, after further mapping and sampling. None found deep mineralisation.",
  assume: { head: ["", "Phoenix", "Nevada Packard"], rows: [
    ["Chance of a discovery", `${pct(phoenix.p)} for the target`, `${pct(packard.p)} for each hole`], ["Value of a discovery", usdm(phoenix.v), "not needed"], ["Drilling the target", usdm(phoenix.d), "not needed"], ["Survey", usdm(phoenix.k), "not needed"],
    ["Real targets the survey flags", pct(phoenix.sens), "not needed"], ["Barren targets it flags", pct(phoenix.fpr), "not needed"], ["Link between holes", "not needed", String(packard.rho)]] },
  why: [
    "Chance at Phoenix: a 2020 study repeats a rule of thumb of perhaps one mine for every 100 to 1,000 exploration projects. We take the hopeful end.",
    "Value: what the 2023 feasibility study says Phoenix is worth, C$1.43bn, turned into US dollars. Nobody knew that before drilling, so it flatters the bet.",
    "Drilling and survey costs, and how often the survey is right: our guesses. We found no published figures for them in our library.",
    "Chance at Nevada Packard: higher, because silver was already known there. The holes share the same geology, so we link them.",
  ],
  steps: [
    `Phoenix, drill now: ${pct(phoenix.p)} × ${usdm(phoenix.v)} − ${usdm(phoenix.d)} = ${usdm(ph.drill)} on average.`,
    `Phoenix, survey first: a good result lifts the odds from ${pct(phoenix.p)} to ${pct(ph.postPos)}, and a bad one rules the target out. That makes ${usdm(ph.survey)} on average after paying for the survey.`,
    `If the discovery were worth half as much, drilling now would ${half.drill < 0 ? "lose" : "make"} ${usdm(Math.abs(half.drill))} on average, while surveying first would still make ${usdm(half.survey)}.`,
    `Nevada Packard: 23 misses in a row had a ${pct(pk.failAlone)} chance if the holes were unrelated, and ${pct(pk.fail)} with the link.`,
  ],
  lesson: "A survey pays most when discoveries are rare and drilling is dear. Even at decent odds, a long run of dry holes is not unusual.",
  note: "Two cases cannot tell you how reliable surveys are.",
  sources: ["Odds: Ericsson and others (2020), Mineral Economics, doi 10.1007/s13563-020-00233-4", "Phoenix: Denison Mines, NI 43-101 technical report (June 2023); exchange rate: BIS average for June 2023", "Nevada Packard: Coeur Mining, NI 43-101 technical report for Rochester (December 2020)"],
  links: [{ href: url("/tools/explore", (q) => writeExplore(q, phoenix)), link: "Open the tool with the Phoenix numbers" }, { href: url("/tools/explore", (q) => writeExplore(q, packard)), link: "Open it with the Nevada Packard holes" }],
};

const gallium = { ...GAMES, a: "China", b: "United States", v1: 4, c1: 10, v2: 4, c2: 10 }, cobalt = { ...GAMES, a: "DR Congo", b: "Main buyer", v1: 8, c1: 5, v2: 3, c2: 5 };
const ga = twoPlayer(gallium).pay.a, co = twoPlayer(cobalt).pay, QUOTA = 0.52, RISE = 1.2;
const gamesReal: Real = {
  title: "Real examples: gallium and cobalt",
  intro: "China banned gallium exports to the United States in December 2024, suspended the ban for a year in November 2025, and in November 2026 extended the pause to 27 January 2027. DR Congo stopped cobalt exports in February 2025, moved to quotas that October, and stopped exports again on 30 November 2026. This is the position on 24 December 2026.",
  assume: { head: ["", "Prize", "Cost of a conflict"], rows: [["China", num(gallium.v1), num(gallium.c1)], ["United States", num(gallium.v2), num(gallium.c2)], ["DR Congo", num(cobalt.v1), num(cobalt.c1)], ["Main cobalt buyer", num(cobalt.v2), num(cobalt.c2)]] },
  why: [
    "Only the ratio of prize to cost matters, so the scale is arbitrary.",
    "China and the United States: a conflict costs each more than winning is worth, because the ban lasted less than a year before it was paused. For the United States, pushing means limits on its own exports, such as chips.",
    `DR Congo: the prize is above the cost, because restricting seems to have paid. Its quota for 2026 and 2027 is about ${pct(QUOTA)} of 2024 exports, and prices rose by about ${pct(RISE)} in 2025. Roughly, ${QUOTA} × ${1 + RISE} = ${num(QUOTA * (1 + RISE))}, or ${pct(QUOTA * (1 + RISE) - 1)} more income from about half the cobalt.`,
    "The buyer: a small prize, because cobalt has few other large sources. For the buyer, pushing means hitting back and yielding means paying up.",
  ],
  steps: [
    `Gallium, both push: each gets (${gallium.v1} − ${gallium.c1}) / 2 = ${num(ga[0][0])}. If both ease off, each gets ${num(ga[1][1])}. So the pause suits both better than the ban did.`,
    `But the pause is not stable: if one side pushes while the other eases off, it gets ${num(ga[0][1])} instead of ${num(ga[1][1])}. ${twoPlayerStatements(gallium)[0]}`,
    `Cobalt: ${twoPlayerStatements(cobalt)[0].replace("restricts exports", "restricts").replace("keeps supplying", "yields")} DR Congo gets ${num(co.a[0][1])} and the buyer ${num(co.b[0][1])}.`,
    `That flips if a conflict comes to cost DR Congo more than ${cobalt.v1}, for example if buyers move to batteries without cobalt.`,
  ],
  lesson: "With these numbers, DR Congo has reason to keep restricting, while the gallium pause needs something the game leaves out, such as repeated dealings or a deal on other issues.",
  note: "The income sum ignores costs and stockpiles. When it stopped exports again, DR Congo's regulator was reported to blame falling prices and oversupply, so the gain may not last. We found no published prize or cost for any of these players.",
  sources: ["Gallium: USGS, Mineral Commodity Summaries 2026; the extension: Voice of America, 26 November 2026", "Cobalt prices and 2025 measures: IEA, Global Critical Minerals Outlook 2026", "Quota share: Ifri (November 2026)", "Cobalt halt: ARECOMS notice 2026/004 of 23 November 2026, as reported by cop.cd and Skillings"],
  links: [{ href: url("/tools/games", (q) => writeGames(q, gallium)), link: "Open the tool with the gallium numbers" }, { href: url("/tools/games", (q) => writeGames(q, cobalt)), link: "Open it with the cobalt numbers" }],
};
export const REAL: Partial<Record<RealTool, Real>> = { explore: exploreReal, games: gamesReal };
