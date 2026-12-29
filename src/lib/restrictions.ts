// Restriction history (/tools/restrictions): what happened to prices and to other producers' output after past export restrictions.
// The cases are chosen and dated by hand: the OECD inventory cannot be scanned for them (yearly licence renewals look like new rules, and a quota that is cut
// looks like one that already existed). Pure arithmetic, no imports, so the page and the tests share it.

export type Source = { label: string; url: string };
export type Kind = "Export ban" | "Export quota" | "Export licences" | "Export stop, then quota";
export type Case = {
  id: string; country: string; mineral: string; kind: Kind;
  /** First public announcement and the day it took effect. They set the "before" year for prices and for output. */
  announced: string; start: string;
  what: string; changes: { date: string; text: string }[]; note: string;
  /** True when the dates were read on a government, WTO or trade-tracker page; false when they rest on news reports or search results. */
  confirmed: boolean;
  /** False for recent cases, where other producers have not had time to respond. */
  old: boolean;
  series: string | null; priceLabel: string; warning?: string;
  commodity: string; producer: string; sources: Source[];
};
const US_BAN = "China also banned exports to the United States on 3 December 2024 and suspended that ban on 9 November 2025; the suspension was later extended to 27 January 2027.";
const GTA = "Global Trade Alert", W = " (World Bank Pink Sheet)";
const GAP = "Prices now differ by region. The IEA reported in 2026 that prices in Europe were several times higher than in China, so this US average is only one view.";
const FEB25: Pick<Case, "announced" | "start" | "kind" | "country" | "producer" | "confirmed" | "old" | "changes" | "sources"> = {
  announced: "2025-02-04", start: "2025-02-04", kind: "Export licences", country: "China", producer: "China", confirmed: false, old: false, changes: [],
  sources: [{ label: "SMM: text of Announcement No. 10 of 2025", url: "https://news.metal.com/newscontent/103158882" }, { label: "Pillsbury: which controls remain in force (November 2025)", url: "https://pillsburylaw.com/en/news-and-insights/china-suspends-export-controls-certain-critical-minerals-related-items.html" }],
};
const INDO14 = [
  { label: "USGS Minerals Yearbook, Indonesia 2017-18", url: "https://pubs.usgs.gov/myb/vol3/2017-18/myb3-2017-18-indonesia.pdf" },
  { label: "White & Case: the January 2017 rules", url: "https://www.whitecase.com/sites/default/files/files/download/publications/changes-in-non-refined-mineral-export-and-divestment-policies-in-indonesian-mining.pdf" },
];

export const CASES: Case[] = [
  {
    id: "china-rare-earths-2010", country: "China", mineral: "Rare earths", kind: "Export quota", announced: "2010-07-01", start: "2010-07-01", confirmed: false, old: true,
    what: "China cut its export quota to 30,258 tonnes for 2010, 40% below 2009. Quotas had existed for years; this was the sharp cut. The month is approximate.",
    changes: [{ date: "2015-01-01", text: "Quotas ended" }, { date: "2015-05-01", text: "Export taxes ended" }],
    note: "Prices had fallen most of the way back before the quotas ended, so ending them did not cause the fall. US mining restarted in 2012 and had stopped again by 2016; Australian output kept growing. Output by country starts in 2013 here, so there is no picture of who mined what before the cut.",
    series: "Rare earths: Unit value ($/t) (USGS DS140)", priceLabel: "US average value, US$ per tonne", commodity: "Rare Earths", producer: "China",
    sources: [{ label: "WTO dispute DS431", url: "https://www.wto.org/english/tratop_e/dispu_e/cases_e/ds431_e.htm" }, { label: "US Trade Representative, May 2015", url: "https://ustr.gov/about-us/policy-offices/press-office/press-releases/2015/may/statement-us-trade-representative" }, { label: "SMM: 2010 quota", url: "https://news.metal.com/newscontent/3033293/china-cuts-2010-rare-earth-export-quota-40-pct-paper" }],
  },
  {
    id: "indonesia-nickel-2014", country: "Indonesia", mineral: "Nickel ore", kind: "Export ban", announced: "2014-01-12", start: "2014-01-12", confirmed: false, old: true,
    what: "Indonesia banned exports of unprocessed ore to push companies to build smelters at home.",
    changes: [{ date: "2017-01-11", text: "Low-grade ore allowed out" }],
    note: "The price rise faded within about a year, well before the ban was relaxed. Philippine output rose for two years, then fell sharply in 2016. Output in other countries fell, so together they replaced none of what Indonesia lost.",
    series: `Nickel${W}`, priceLabel: "World price, US$ per tonne", commodity: "Nickel", producer: "Indonesia", sources: INDO14,
  },
  {
    id: "indonesia-bauxite-2014", country: "Indonesia", mineral: "Bauxite", kind: "Export ban", announced: "2014-01-12", start: "2014-01-12", confirmed: false, old: true,
    what: "The same ban as for nickel ore. Indonesia had been the largest supplier of bauxite to other countries.",
    changes: [{ date: "2017-01-11", text: "Washed bauxite allowed out" }],
    note: "Malaysia boomed for two years, until it halted mining in its main bauxite state in January 2016 because of pollution. Guinea's growth lasted.",
    series: null, priceLabel: "", commodity: "Bauxite", producer: "Indonesia",
    sources: [...INDO14, { label: "Bloomberg: Malaysia halts bauxite mining", url: "https://www.bloomberg.com/news/articles/2016-01-06/malaysia-to-ban-bauxite-mining-for-3-months-to-fight-pollution" }],
  },
  {
    id: "indonesia-nickel-2020", country: "Indonesia", mineral: "Nickel ore", kind: "Export ban", announced: "2019-09-02", start: "2020-01-01", confirmed: false, old: true,
    what: "Indonesia brought back the full nickel ore ban two years earlier than planned. A WTO panel ruled against it in November 2022; Indonesia appealed.",
    changes: [], note: "The price jumped around the announcement but was nearly back to its old level by December 2019, before the ban even took effect. Later swings had other causes, such as the pandemic. Indonesia's output dipped in 2020, the first pandemic year. After that the big winner was Indonesia itself, whose mines now feed its own smelters.",
    series: `Nickel${W}`, priceLabel: "World price, US$ per tonne", commodity: "Nickel", producer: "Indonesia",
    sources: [{ label: "WTO dispute DS592", url: "https://www.wto.org/english/tratop_e/dispu_e/cases_e/ds592_e.htm" }, { label: "Al Jazeera, 2 September 2019", url: "https://www.aljazeera.com/economy/2019/9/2/worlds-biggest-nickel-ore-maker-bans-exports-from-january-2020" }],
  },
  {
    id: "zimbabwe-lithium-2022", country: "Zimbabwe", mineral: "Lithium ore", kind: "Export ban", announced: "2022-12-16", start: "2022-12-16", confirmed: true, old: true,
    what: "Zimbabwe banned exports of lithium ore without a permit from the minister. Processed concentrate was generally still allowed out.",
    changes: [{ date: "2026-02-25", text: "Concentrates stopped too" }],
    note: "Zimbabwe was too small a producer in 2022 to move the world price, which fell for other reasons. Its own output grew quickly.",
    series: "Lithium: Price, annual average-real, battery-grade lithium carbonate, dollars per metric ton", priceLabel: "Lithium carbonate, US$ per tonne", commodity: "Lithium", producer: "Zimbabwe",
    sources: [{ label: "Statutory Instrument 213 of 2022", url: "https://www.veritaszim.net/sites/veritas_d/files/SI%202022-213%20Base%20Minerals%20Export%20Control%20%28Lithium%20Bearing%20Ores%20and%20Unbeneficiated%20Lithium%29%20Order%2C%202022.pdf" }, { label: "Al Jazeera, 25 February 2026", url: "https://www.aljazeera.com/news/2026/2/25/zimbabwe-imposes-ban-on-exports-of-all-raw-minerals-and-lithium-concentrate" }],
  },
  {
    id: "indonesia-bauxite-2023", country: "Indonesia", mineral: "Bauxite", kind: "Export ban", announced: "2022-12-21", start: "2023-06-10", confirmed: false, old: false,
    what: "Indonesia stopped bauxite exports again. News reports give 10 June 2023; the OECD inventory gives 17 July 2023, the date of the trade regulation.",
    changes: [], note: "Guinea added far more than Indonesia lost, and the price barely moved.",
    series: "Bauxite: Price, average unit value of imports, free alongside ship (f.a.s.), dollars per metric ton", priceLabel: "Average US import value, US$ per tonne", commodity: "Bauxite", producer: "Indonesia",
    sources: [{ label: "Jakarta Post, December 2022", url: "https://www.thejakartapost.com/paper/2022/12/23/firms-cast-doubt-on-efficacy-of-bauxite-export-ban-by-2023" }, { label: "Trade regulation 22 of 2023 (in Indonesian)", url: "https://jdih.kemendag.go.id/pdf/Regulasi/2023/Permendag%2022%20Tahun%202023.pdf" }],
  },
  {
    id: "china-gallium-2023", country: "China", mineral: "Gallium", kind: "Export licences", announced: "2023-07-03", start: "2023-08-01", confirmed: true, old: false,
    what: "Exporters need a licence for gallium and its compounds.", changes: [{ date: "2024-12-03", text: "Banned to the US" }, { date: "2025-11-09", text: "US ban suspended" }],
    note: `${US_BAN} China makes nearly all the world's gallium, and no other producer has grown noticeably.`, warning: GAP,
    series: "Gallium: Price, average unit value of imports, dollars per kilogram", priceLabel: "Average US import value, US$ per kg", commodity: "Gallium", producer: "China",
    sources: [{ label: GTA, url: "https://globaltradealert.org/intervention/120834-china-government-announces-export-control-measures-for-gallium-and-germanium" }],
  },
  {
    id: "china-germanium-2023", country: "China", mineral: "Germanium", kind: "Export licences", announced: "2023-07-03", start: "2023-08-01", confirmed: true, old: false,
    what: "Exporters need a licence for germanium and its compounds.", changes: [{ date: "2024-12-03", text: "Banned to the US" }, { date: "2025-11-09", text: "US ban suspended" }],
    note: `${US_BAN} Germanium output by country is not published for recent years.`, warning: GAP,
    series: "Germanium: Price, annual average, dollars per kilogram: Germanium metal", priceLabel: "US average price, US$ per kg", commodity: "Germanium", producer: "China",
    sources: [{ label: GTA, url: "https://globaltradealert.org/intervention/120834-china-government-announces-export-control-measures-for-gallium-and-germanium" }],
  },
  {
    id: "china-graphite-2023", country: "China", mineral: "Graphite", kind: "Export licences", announced: "2023-10-20", start: "2023-12-01", confirmed: true, old: false,
    what: "Exporters need a licence for natural flake graphite and some high-grade artificial graphite.", changes: [],
    note: "The price kept falling. China's own output grew.",
    series: "Graphite (Natural): Price, average unit value of imports, dollars per metric ton at foreign ports: Flake", priceLabel: "Average US flake import value, US$ per tonne", commodity: "Graphite (Natural)", producer: "China",
    sources: [{ label: GTA, url: "https://globaltradealert.org/intervention/129576-china-government-announces-export-control-measures-for-graphite" }],
  },
  {
    id: "china-antimony-2024", country: "China", mineral: "Antimony", kind: "Export licences", announced: "2024-08-15", start: "2024-09-15", confirmed: true, old: false,
    what: "Exporters need a licence for antimony ore, metal and compounds.", changes: [{ date: "2024-12-03", text: "Banned to the US" }, { date: "2025-11-09", text: "US ban suspended" }],
    note: `${US_BAN} China's own output was already falling before the controls, so they are not the only possible reason for the price rise.`,
    series: "Antimony: Price, metal, average, dollars per pound", priceLabel: "US average price, US$ per pound", commodity: "Antimony", producer: "China",
    sources: [{ label: GTA, url: "https://globaltradealert.org/intervention/138959-china-government-announces-export-control-measures-for-antimony-and-related-items" }],
  },
  {
    id: "congo-cobalt-2025", country: "DR Congo", mineral: "Cobalt", kind: "Export stop, then quota", announced: "2025-02-22", start: "2025-02-22", confirmed: false, old: false,
    what: "DR Congo stopped all cobalt exports to lift a very low price, then replaced the stop with quotas: 18,125 tonnes for the rest of 2025 and 96,600 tonnes a year for 2026 and 2027.",
    changes: [{ date: "2025-10-16", text: "Quotas replace the stop" }], note: "Mines kept producing while exports were stopped, so output figures do not show the restriction.",
    series: "Cobalt: Price, average, dollars per pound: U.S. spot, cathode", priceLabel: "US spot price, US$ per pound", commodity: "Cobalt", producer: "Congo (Kinshasa)",
    sources: [{ label: "IEA: quota decision", url: "https://www.iea.org/policies/29138-drc-arecoms-decision-no-0042025-cobalt-quota-system" }, { label: "IEA: export suspension", url: "https://www.iea.org/policies/28969-temporary-suspension-of-cobalt-export-from-the-democratic-republic-of-congo" }],
  },
  {
    ...FEB25, id: "china-tungsten-2025", mineral: "Tungsten", what: "Exporters need a licence for ammonium paratungstate and some other tungsten products.", note: "Only one year of figures since the controls began.",
    series: "Tungsten: Price, concentrate, average in-warehouse Rotterdam, dollars per dry metric ton unit of tungsten trioxide", priceLabel: "Concentrate in Rotterdam, US$ per tonne unit", commodity: "Tungsten",
  },
  {
    ...FEB25, id: "china-bismuth-2025", mineral: "Bismuth", what: "Exporters need a licence for bismuth metal and some compounds.", note: "Only one year of figures since the controls began.",
    series: "Bismuth: Price, average, dollars per pound", priceLabel: "US average price, US$ per pound", commodity: "Bismuth",
  },
];

/** t is a year: 2014 for a yearly figure, 2014 + month/12 for the month that starts there. */
export type Point = { t: number; v: number };
export type Series = { monthly: boolean; points: Point[] };
export type Output = Record<string, Point[]>;
const yearOf = (d: string) => +d.slice(0, 4), monthOf = (d: string) => +d.slice(5, 7) - 1;
export const timeOf = (d: string) => yearOf(d) + (monthOf(d) + (+d.slice(8, 10) - 1) / 31) / 12;
/** The last year that was (almost) over when the date fell: a December event counts the year it happened in. */
export const yearBefore = (d: string) => (monthOf(d) >= 10 ? yearOf(d) : yearOf(d) - 1);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
const at = (p: Point[], t: number) => p.find((x) => Math.abs(x.t - t) < 1e-6)?.v ?? null;
const month = (t: number) => Math.round(t * 12);

/** Average before the news: the last full year, or for monthly prices the six months that end a month before it (prices often move on rumours). */
export function baseLevel(s: Series, announced: string): number | null {
  if (!s.monthly) return at(s.points, yearBefore(announced));
  const m = yearOf(announced) * 12 + monthOf(announced), w = s.points.filter((p) => month(p.t) >= m - 7 && month(p.t) < m - 1);
  return w.length === 6 ? mean(w.map((p) => p.v)) : null;
}
/** Every point as a percentage of the level before the news (100 = before). */
export function indexed(s: Series, announced: string): Point[] {
  const b = baseLevel(s, announced);
  return b ? s.points.map((p) => ({ t: p.t, v: (100 * p.v) / b })) : [];
}
/** The average index of several metals, on the case's own time steps: what metal prices in general were doing. */
export function othersIndex(metals: Series[], announced: string, monthly: boolean): Point[] {
  const all = metals.map((s) => indexed(monthly ? s : yearly(s), announced)).filter((p) => p.length);
  if (!all.length) return [];
  return all[0].filter((p) => all.every((q) => at(q, p.t) !== null)).map((p) => ({ t: p.t, v: mean(all.map((q) => at(q, p.t)!)) }));
}
/** Calendar-year averages; years without twelve months are left out. */
export function yearly(s: Series): Series {
  if (!s.monthly) return s;
  const by = new Map<number, number[]>();
  for (const p of s.points) { const y = Math.floor(p.t + 1e-6); by.set(y, [...(by.get(y) ?? []), p.v]); }
  return { monthly: false, points: [...by].filter(([, v]) => v.length === 12).map(([t, v]) => ({ t, v: mean(v) })) };
}

/** A move of less than a tenth counts as little change. */
export const BAND = 10;
/** A price rise counts as following the news if it starts within this many years. */
export const START_WINDOW = 3;
export type PriceResult = {
  /** peak is the top of the first rise after the news; without a rise it is the latest point. others is the change in other metals at that moment. */
  kind: "fell" | "flat" | "faded" | "up"; base: number; peak: Point; last: Point; others: number | null;
  /** When that first rise ended: the first date the price was back within a tenth of the level before. A later rise is not counted. */
  back: number | null;
  /** When at least half of that rise had gone. */
  half: number | null;
};
/** Change figures are percentages against the level before the news. */
export function priceResult(s: Series | null, metals: Series[], announced: string): PriceResult | null {
  const base = s && baseLevel(s, announced);
  if (!s || !base) return null;
  const from = s.monthly ? (yearOf(announced) * 12 + monthOf(announced)) / 12 : yearBefore(announced) + 1;
  const after = indexed(s, announced).filter((p) => p.t >= from - 1e-6).map((p) => ({ t: p.t, v: p.v - 100 }));
  if (!after.length) return null;
  const last = after[after.length - 1], i = after.findIndex((p) => p.v > BAND && p.t < from + START_WINDOW - 1e-6), j = i < 0 ? -1 : after.findIndex((p, k) => k > i && p.v <= BAND);
  const peak = i < 0 ? last : after.slice(i, j < 0 ? undefined : j).reduce((a, p) => (p.v > a.v ? p : a)), back = j < 0 ? null : after[j].t;
  const half = i < 0 ? null : after.find((p) => p.t > peak.t && p.v <= peak.v / 2)?.t ?? null;
  const o = at(othersIndex(metals, announced, s.monthly), peak.t), kind = i >= 0 ? (back === null ? "up" : "faded") : last.v < -BAND ? "fell" : "flat";
  return { kind, base, peak, last, others: o === null ? null : o - 100, back, half };
}

export type SupplyResult = {
  base: number; last: number;
  /** True when output by country starts only after the restriction, so nothing can be said about lost output. */
  late: boolean;
  own: { base: number; last: number; low: Point }; world: { base: number; last: number };
  /** Of the output the restricting country lost at its lowest point (within three years), the share other countries had added by then; null if it lost under 5%. */
  filled: number | null;
  /** First year after a fall in which world output was back at its old level. */
  worldBack: number | null;
  /** Biggest rises to a country's best year within three years of the base year. */
  gainers: { country: string; from: number; to: number; year: number }[];
};
const NOT_A_COUNTRY = /^(world|other)/i;
export function supplyResult(o: Output | undefined, producer: string, start: string): SupplyResult | null {
  const own = o?.[producer], world = o?.World;
  if (!own || !world) return null;
  const want = yearBefore(start), first = own.find((p) => p.t >= want && at(world, p.t) !== null)?.t, base = first ?? want, late = base > want, b = at(own, base), wb = at(world, base);
  const both = own.filter((p) => p.t > base && at(world, p.t) !== null), last = both[both.length - 1];
  if (b === null || wb === null || !last) return null;
  const low = both.filter((p) => p.t <= base + 3).reduce((a, p) => (p.v < a.v ? p : a), both[0]), lost = b - low.v;
  const fell = world.find((p) => p.t > base && p.v < wb), back = fell && world.find((p) => p.t > fell.t && p.v >= wb);
  // A country with no figure for the base year is measured from the year before; with neither it is left out, because a gap is not a zero.
  const gainers = Object.entries(o!).filter(([c]) => c !== producer && !NOT_A_COUNTRY.test(c)).flatMap(([country, p]) => {
    const from = at(p, base) ?? at(p, base - 1), window = p.filter((x) => x.t > base && x.t <= base + 3);
    if (from === null || !window.length) return [];
    const top = window.reduce((a, x) => (x.v > a.v ? x : a));
    return [{ country, from, to: top.v, year: top.t }];
  }).filter((g) => g.to - g.from > 0.01 * wb).sort((x, y) => y.to - y.from - (x.to - x.from)).slice(0, 3);
  return {
    base, last: last.t, late, own: { base: b, last: last.v, low }, world: { base: wb, last: at(world, last.t)! },
    filled: !late && lost > 0.05 * b ? (at(world, low.t)! - low.v - (wb - b)) / lost : null, worldBack: back && !late ? back.t : null, gainers,
  };
}
