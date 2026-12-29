// Deal check (/tools/deals): who has to act first in a minerals deal, and what protects them if the other side does not follow.
// The deals are picked and read by hand; the answers are our own words, with the article or section they rest on. The ideas behind the five questions (the risk of going first,
// each side's alternatives, promises that can be checked) decide what is asked; nothing here is a calculated verdict and there is deliberately no overall score.

export type Basis = "text" | "company" | "second-hand";
export type Answer = { short: string; detail: string; ref?: string };
export type Source = { label: string; url?: string };
export type Term = {
  kind: "sicomines" | "mp" | "serra-verde"; label: string; unit: string; min: number; max: number; step: number;
  /** Database price series used as the starting point, and its divisor (1 when units match). */
  series: string; note: string;
};
export type Deal = {
  id: string; name: string; between: string; signed: string; minerals: string; basis: Basis; status: string; what: string; warning?: string;
  first: Answer; firm: Answer; exit: Answer; check: Answer; other: Answer;
  since: { date: string; text: string; weak?: boolean }[]; missing: string[];
  shares: { commodity: string; stage: "mine" | "refinery"; country: string }[]; imports?: { commodity: string; form: string; label: string }[];
  term?: Term; sources: Source[];
};

export const NDPR_SERIES = "Rare Earths: Price, average, dollars per kilogram: Neodymium-praseodymium (NdPr) oxide, 99% minimum", COPPER_SERIES = "Copper (World Bank Pink Sheet)";

export const DEALS: Deal[] = [
  {
    id: "us-dr-congo-2025", name: "United States and DR Congo", between: "two governments", signed: "2025-12-04", minerals: "Copper, cobalt and other critical minerals", basis: "text", status: "In force",
    what: "A strategic partnership that gives US investors an early chance at Congolese mining projects, in return for closer economic and security ties.",
    first: { short: "DR Congo", detail: "It must change its tax law within 12 months, including a ten-year stability clause and VAT refunds within 90 days. US investors get the first chance to offer on reserve projects: three months to propose and up to six to negotiate, nine at most.", ref: "Articles VII and XII.2" },
    firm: { short: "Mostly on one side", detail: "By our count, about 17 “shall” promises fall on DR Congo alone and none on the United States alone, beyond a promise to “consider the feasibility” of support. Neither side has to spend anything, and security is an area they “intend to explore”.", ref: "Articles III.2, VII.13 and XVI.2" },
    exit: { short: "Slow: five years' notice", detail: "Either side can end it in writing, but the end takes effect five years later. Questions are settled by consultation; there is no court or arbitration.", ref: "Articles XVI.1 and XVIII.4" },
    check: { short: "Partly", detail: "A joint committee with five officials from each side follows progress, and a joint review is due every three years. The text sets no penalty for a broken promise.", ref: "Articles VI and XVIII.3" },
    other: { short: "DR Congo, in cobalt", detail: "It is by far the largest cobalt miner. It may sign with other countries, and it has the final say on which proposal to accept, within the terms of the agreement.", ref: "Articles VII.8 and XVIII.6" },
    since: [
      { date: "2026-08-07", text: "DR Congo passed the tax law: ten years of stability, renewable once. Press reports do not mention the 90-day VAT refund." },
      { date: "2026-08-26", text: "Rail concession signed for the Lobito corridor. The US share of the money was not stated." },
      { date: "2026-11", text: "Second joint committee meeting of the year. No US investment amount was announced." },
    ],
    missing: ["A signed copy: the text on the State Department site still has blanks for the place, date and names", "Whether the 90-day VAT refund is in the new law", "The list of reserve projects: a first list was reportedly named in 2026, but we have not seen it", "The outcome of a reported challenge in DR Congo's Constitutional Court"],
    shares: [{ commodity: "Cobalt", stage: "mine", country: "Congo (Kinshasa)" }, { commodity: "Copper", stage: "mine", country: "Congo (Kinshasa)" }], imports: [{ commodity: "Cobalt", form: "Metal, oxide, and salts", label: "cobalt" }, { commodity: "Copper", form: "Refined copper", label: "refined copper" }],
    sources: [
      { label: "Agreement text, US State Department", url: "https://www.state.gov/strategic-partnership-agreement-between-the-government-of-the-united-states-of-america-and-the-government-of-the-democratic-republic-of-the-congo" },
      { label: "Tax law of August 2026, DosEco", url: "https://doseco.cd/2026/08/11/rdc-felix-tshisekedi-promulgue-une-loi-sur-la-stabilite-fiscale-de-dix-ans-pour-certains-projets-strategiques/" },
      { label: "Progress after a year, NotreAfrik, 20 November 2026", url: "https://notreafrik.com/accord-minier-rdc-etats-unis-bilan/" },
      { label: "Joint committee statement, Actualite.cd, 8 November 2026", url: "https://actualite.cd/2026/11/08/accord-de-partenariat-strategique-rdc-usa-les-parties-saluent-ladoption-de-la" },
    ],
  },
  {
    id: "sicomines-2008", name: "DR Congo and Chinese companies (Sicomines)", between: "a government and companies", signed: "2008-04-22", minerals: "Copper and cobalt", basis: "second-hand", status: "In force, changed in March 2024",
    what: "Mining rights in exchange for roads and other public works, paid for from the mine's income. The Chinese companies hold 68% of the mine and DR Congo 32%.",
    warning: "We have not read this contract. These answers rest on a research profile and civil-society reports, so treat them with more care than the others.",
    first: { short: "DR Congo", detail: "It gave the mining rights at the start; the public works were to follow as the mine earned money." },
    firm: { short: "Depends on the copper price", detail: "Since 2024 the promise is $324 million a year of public works until 2040, but only in full if copper is at least $8,000 a tonne. It shrinks to nothing at $5,200." },
    exit: { short: "Not found", detail: "None of the sources we read describes how either side can leave." },
    check: { short: "Weakly", detail: "A state audit in 2023 found about $1 billion of the promised $3 billion had been spent. A change made in 2017 only came to light in 2021." },
    other: { short: "The Chinese side", detail: "The companies already hold most of the mine, and China refines about half the world's copper. DR Congo tried to raise its stake in the last round and did not succeed." },
    since: [
      { date: "2024-03", text: "Fifth amendment: more public works, tied to the copper price, and a payment of 1.2% of sales to the government." },
      { date: "2026-10-13", text: "A Congolese campaign group estimates that the country has missed $412.6 million since the change. This is the group's own figure, not an established loss.", weak: true },
    ],
    missing: ["The contract itself, and its exit and dispute terms", "What was actually paid in 2024, 2025 and 2026", "What the formula pays when copper is between $8,000 and $12,000: the sources differ"],
    shares: [{ commodity: "Cobalt", stage: "mine", country: "Congo (Kinshasa)" }, { commodity: "Copper", stage: "mine", country: "Congo (Kinshasa)" }, { commodity: "Copper", stage: "refinery", country: "China" }],
    term: { kind: "sicomines", label: "Copper price", unit: "$/t", min: 4000, max: 16000, step: 100, series: COPPER_SERIES, note: "World Bank monthly average" },
    sources: [
      { label: "Sicomines profile, AidData, January 2026", url: "https://docs.aiddata.org/reports/china-transition-minerals-2025/Sicomines_Copper_Cobalt_Mine_Chinese_Financing_for_Transition_Minerals.pdf" },
      { label: "Analysis of the 2024 change, Resource Matters, May 2024", url: "https://www.resourcematters.org/en/ressources/the-sicomines-contract-a-controversial-renegotiation-and-persistent-imbalances/" },
      { label: "The $412.6 million dispute, Congo Mining Network, October 2026", url: "https://congominingnetwork.com/sicomines-deal-the-4126-million-dispute-over-congos-infrastructure-funding" },
    ],
  },
  {
    id: "mp-materials-2025", name: "MP Materials and the US Department of War", between: "a company and a government", signed: "2025-07-09", minerals: "Rare earths (NdPr) and magnets", basis: "company", status: "In force",
    what: "A guaranteed minimum price and guaranteed magnet sales for the main US rare-earth miner, which must build a second magnet plant.",
    first: { short: "The US government", detail: "It paid $400 million for shares, lent $150 million and started price support in October 2025, before the new plant was built.", ref: "10-K for 2025, agreement with the DoW" },
    firm: { short: "Firm on both sides", detail: "A floor of $110/kg for NdPr until the end of 2035, purchase of all the new plant's magnets for ten years, and at least $140 million a year of plant earnings once it is at full output.", ref: "10-K for 2025" },
    exit: { short: "Not found", detail: "The filings we read do not set out exit terms. The company lists the risks instead: money that Congress must keep approving, a ruling that the deal was not authorised, or a change of government.", ref: "10-K for 2025, risk factors" },
    check: { short: "Yes", detail: "Payments are worked out every quarter from a benchmark price, and appear in the company's public accounts." },
    other: { short: "Few on either side", detail: "The company stopped selling to China in July 2025, and the government has few other domestic sources. China mines most of the world's rare earths." },
    since: [
      { date: "2026-04", text: "The company bought the site for the new plant in Northlake, Texas, and is building there. It expects to begin commissioning in 2028." },
      { date: "2026-09-30", text: "$68.0 million of price support in the first nine months of 2026, of which $8.1 million came in the third quarter." },
    ],
    missing: ["The exit and default terms in the contracts themselves"],
    shares: [{ commodity: "Rare Earths", stage: "mine", country: "United States" }, { commodity: "Rare Earths", stage: "mine", country: "China" }], imports: [{ commodity: "Rare Earths", form: "Rare-earth compounds and metals", label: "rare-earth compounds and metals" }],
    term: { kind: "mp", label: "NdPr price", unit: "$/kg", min: 40, max: 200, step: 1, series: NDPR_SERIES, note: "USGS yearly average. The contract uses its own benchmark, so the real payment will differ" },
    sources: [{ label: "MP Materials, annual report (10-K) for 2025, in the platform's library" }, { label: "MP Materials, quarterly report (10-Q) to September 2026", url: "https://s25.q4cdn.com/570172628/files/content_files/10Q-MP-Q3-2026-Earnings-FINAL.pdf" }],
  },
  {
    id: "us-australia-2025", name: "United States and Australia", between: "two governments", signed: "2025-10-20", minerals: "Critical minerals and rare earths", basis: "text", status: "In effect, not binding",
    what: "A framework to back mining and processing projects in both countries with public money.",
    first: { short: "Neither", detail: "Every promise is made jointly, so nobody carries the risk of moving first." },
    firm: { short: "Intentions only", detail: "The text says it creates no legally binding obligations. The clearest promise is steps to provide at least $1 billion of financing for projects in each country within six months.", ref: "Section II.4" },
    exit: { short: "Easy: 30 days' notice", detail: "Either side can leave in writing. A meeting must be held within ten days if one side asks.", ref: "Sections II.2 and II.3" },
    check: { short: "Partly", detail: "The amount and the dates can be checked, but nobody has to report and nothing happens if they are missed." },
    other: { short: "Both sides", detail: "Australia is the largest lithium miner and sells worldwide; the United States can work with other suppliers." },
    since: [
      { date: "2026-03-14", text: "Ministers met in Tokyo. Their joint statement says each country has taken measures to provide at least $1 billion." },
      { date: "2026-11-11", text: "An Australian university researcher found no public signed loan from seven US letters of interest, worth over $2.2 billion. Private agreements are possible." },
    ],
    missing: ["How much money has actually been paid out"],
    shares: [{ commodity: "Lithium", stage: "mine", country: "Australia" }, { commodity: "Rare Earths", stage: "mine", country: "Australia" }], imports: [{ commodity: "Lithium", form: "All", label: "lithium" }, { commodity: "Rare Earths", form: "Rare-earth compounds and metals", label: "rare-earth compounds and metals" }],
    sources: [
      { label: "Framework text, White House", url: "https://www.whitehouse.gov/briefings-statements/2025/10/united-states-australia-framework-for-securing-of-supply-in-the-mining-and-processing-of-critical-minerals-and-rare-earths/" },
      { label: "Ministerial joint statement, US Department of Energy, March 2026", url: "https://www.energy.gov/articles/united-states-and-australia-meet-mining-minerals-and-metals-investment-ministerial" },
      { label: "One year on, University of Technology Sydney, November 2026", url: "https://www.uts.edu.au/news/2026/11/one-year-on-what-has-the-australiaus-critical-minerals-framework-delivered" },
    ],
  },
  {
    id: "us-indonesia-2026", name: "United States and Indonesia", between: "two governments", signed: "2026-02-19", minerals: "Nickel and other critical minerals", basis: "text", status: "Signed, not in force",
    what: "A trade agreement in which Indonesia opens its mineral exports and investment rules, in return for a set US tariff rate.",
    warning: "These answers describe the text signed in February 2026. A news report says it was amended in December 2026, and the new text has not been published.",
    first: { short: "Indonesia", detail: "It must remove restrictions on exporting critical minerals to the United States and hold foreign-owned processing plants to its mining quotas.", ref: "Annex III, Article 6.1" },
    firm: { short: "Mostly on one side", detail: "By our count the whole document says “Indonesia shall” about 200 times and “the United States shall” nine times. The main US promise is the tariff rate; on financing, its agencies need only consider support.", ref: "Articles 1.1 and 6.1" },
    exit: { short: "Easy: 30 days' notice", detail: "Either side can leave in writing. The United States may also end it if Indonesia signs a trade deal that threatens essential US interests.", ref: "Articles 5.3 and 7.4" },
    check: { short: "Each side judges the other", detail: "If one side thinks the other has broken a promise, it may act under its own law. There is no neutral referee, and new US tariffs remain possible.", ref: "Article 7.3" },
    other: { short: "Indonesia, in nickel", detail: "It mines about two thirds of the world's nickel. But the United States buys most of its nickel elsewhere, and Indonesia wants access to the US market for many other goods." },
    since: [
      { date: "2026-07", text: "Still not approved by Indonesia, according to a Singapore research institute." },
      { date: "2026-12", text: "Reported change: extra US tariffs capped at 18%. One news source; the text is not public.", weak: true },
    ],
    missing: ["The amended text, and whether the minerals article changed", "When, or whether, Indonesia's parliament will approve it"],
    shares: [{ commodity: "Nickel", stage: "mine", country: "Indonesia" }, { commodity: "Cobalt", stage: "mine", country: "Indonesia" }], imports: [{ commodity: "Nickel", form: "Primary nickel", label: "primary nickel" }],
    sources: [
      { label: "Agreement text, US Trade Representative", url: "https://ustr.gov/sites/default/files/files/Press/Releases/2026/02.19.26%20US-IDN%20ART%20Full%20Agreement%20-%20US%20Final%20for%20Website%20sanitized.pdf" },
      { label: "ISEAS Perspective 2026/54, July 2026", url: "https://www.iseas.edu.sg/wp-content/uploads/2026/07/ISEAS-Perspective_2026_54.pdf" },
      { label: "Report of the December change, ByteWire News", url: "https://bytewire.news/indonesia-us-reciprocal-trade-deal-amended-cap-added-tariffs-18/" },
    ],
  },
  {
    id: "us-ukraine-2025", name: "United States and Ukraine", between: "two governments", signed: "2025-04-30", minerals: "Critical minerals, oil and gas", basis: "text", status: "In force",
    what: "A joint investment fund, paid into by Ukraine from new mining and energy licences and by the United States in money or military aid.",
    warning: "A second agreement on how the fund works has not been published, so part of the deal cannot be checked. The definitions were read in a law firm's summary.",
    first: { short: "Ukraine", detail: "It must pay in about half of the state's income from new licences and change its laws to match the deal. The United States “plans to” contribute, and new military aid counts as its share.", ref: "Articles II and VI, Appendix A" },
    firm: { short: "Mostly on one side", detail: "Ukraine's duties are firm and override its own laws, including later ones. The US contribution has no stated amount, and there is no security guarantee.", ref: "Articles II and VI" },
    exit: { short: "Only if both agree", detail: "The agreement has no end date and no way for one side to leave alone. Disputes are settled by talking; there is no court or arbitration.", ref: "Articles IX and XI.3" },
    check: { short: "Partly", detail: "A joint board approves the investments, so both sides see the decisions. The detailed rules are in the unpublished agreement." },
    other: { short: "Few for Ukraine", detail: "It keeps ownership of its minerals and decides where mining happens, but it was seeking US support during a war. US buyers get a chance to negotiate purchases at market terms, not a guaranteed supply.", ref: "Recitals and Article VIII" },
    since: [
      { date: "2025-05-23", text: "In force. Each side committed $75 million to start the fund." },
      { date: "2026-03-25", text: "First investment, in a drone-electronics firm rather than a mine." },
      { date: "2026-10-02", text: "First minerals deal: about $30 million for a joint platform with BGV Group, for early-stage projects." },
    ],
    missing: ["The partnership agreement that sets the fund's rules", "How much has been paid in beyond the first $150 million"],
    shares: [], sources: [
      { label: "Agreement text, copy in the Kyiv Independent", url: "https://kyivindependent.com/the-full-text-of-the-us-ukraine-minerals-agreement/" },
      { label: "Legal summary, Norton Rose Fulbright", url: "https://www.nortonrosefulbright.com/en/knowledge/publications/7516f1f6/us-ukraine-minerals-deal-digging-into-the-detail" },
      { label: "Start of the fund, Government of Ukraine", url: "https://www.kmu.gov.ua/en/news/amerykansko-ukrainskyi-investytsiinyi-fond-vidbudovy-hotovyi-do-pershykh-investytsiinykh-proiektiv-u-2026-rotsi" },
      { label: "First investment, US International Development Finance Corporation", url: "https://www.dfc.gov/media/press-releases/urif-announces-first-investment-strengthening-ukraines-security-and-unlocking" },
      { label: "First minerals deal, Kyiv Post", url: "https://www.kyivpost.com/post/86016" },
    ],
  },
  {
    id: "serra-verde-2026", name: "Serra Verde and a US-backed buyer", between: "a company and a government-funded buyer", signed: "2026-08-24", minerals: "Rare earths, Brazil", basis: "company", status: "In force",
    what: "A US-funded company buys all first-phase output from a Brazilian rare-earth mine for 15 years, at guaranteed minimum prices.",
    first: { short: "The buyer", detail: "Its funding was put in place before deliveries began, including $750 million from the US Department of War.", ref: "Company releases, 24 August 2026" },
    firm: { short: "Firm on both sides", detail: "The buyer must pay whether or not it takes delivery. The floors are $110/kg for neodymium and praseodymium, $575 for dysprosium and $2,050 for terbium." },
    exit: { short: "Partly known", detail: "The filing warns that the deal could end if the debt financing is not completed in time. On certain events, the buyer may purchase the company that holds the mine.", ref: "USA Rare Earth 10-Q to September 2026, risk factors" },
    check: { short: "Partly", detail: "Deliveries and prices can be measured. What we read does not say which events would let the buyer take the mine." },
    other: { short: "Few for the mine", detail: "All first-phase output is promised to one buyer. Brazil mines well under 1% of the world's rare earths, while China mines most of them." },
    since: [{ date: "2026-08-24", text: "Took effect once the buyer's funding was in place. A $500 million loan was still only a commitment letter." }, { date: "2026-09-03", text: "USA Rare Earth completed its purchase of Serra Verde." }],
    missing: ["How gains above the floor prices are split", "The events that let the buyer purchase the mine company", "The contract itself"],
    shares: [{ commodity: "Rare Earths", stage: "mine", country: "Brazil" }, { commodity: "Rare Earths", stage: "mine", country: "China" }], imports: [{ commodity: "Rare Earths", form: "Rare-earth compounds and metals", label: "rare-earth compounds and metals" }],
    term: { kind: "serra-verde", label: "Neodymium or praseodymium price", unit: "$/kg", min: 40, max: 200, step: 1, series: NDPR_SERIES, note: "USGS yearly average for NdPr oxide. The contract's own price basis was not found" },
    sources: [
      { label: "Serra Verde release, 24 August 2026 (SEC filing)", url: "https://www.sec.gov/Archives/edgar/data/0001970622/000121390026092810/ea030292401ex99-2.htm" },
      { label: "USA Rare Earth release, 24 August 2026 (SEC filing)", url: "https://www.sec.gov/Archives/edgar/data/0001970622/000121390026092810/ea030292401ex99-1.htm" },
      { label: "USA Rare Earth, quarterly report (10-Q) to September 2026", url: "https://www.sec.gov/Archives/edgar/data/0001970622/000197062226000072/usar-20260930.htm" },
    ],
  },
  {
    id: "ngualla-2023", name: "Ngualla and Shenghe", between: "two companies", signed: "2023-08-08", minerals: "Rare earths, Tanzania", basis: "company", status: "Buyer took over the owner in 2025",
    what: "An Australian company, Peak Rare Earths, promised all the concentrate from its Tanzanian project to China's Shenghe for seven years.",
    first: { short: "The project", detail: "It promised all its concentrate before the mine was funded. Shenghe's help with building and funding was only a non-binding memorandum." },
    firm: { short: "Firm, once conditions are met", detail: "Shenghe must pay whether or not it takes delivery, but only after funding is in place and approvals are given. The price follows the market, with no floor." },
    exit: { short: "If funding or a promise fails", detail: "Either a breach not fixed in 30 days, or no project funding within six months of the design study." },
    check: { short: "Yes", detail: "The price follows a published Chinese quote, and take-or-pay deliveries are easy to count." },
    other: { short: "Few for the project", detail: "Shenghe already owned about 19.8% of Peak and had the skills to build the plant. Tanzania's government holds 16% of the project." },
    since: [
      { date: "2024-05", text: "Target date for the start of construction. It was missed." },
      { date: "2025-09-19", text: "Shenghe's takeover of Peak became legally effective, valuing the company at A$195 million." },
    ],
    missing: ["Whether construction has started since the takeover: we found no sign of it"],
    shares: [{ commodity: "Rare Earths", stage: "mine", country: "Tanzania" }, { commodity: "Rare Earths", stage: "mine", country: "China" }],
    sources: [
      { label: "Peak Rare Earths announcement, ASX, 9 August 2023", url: "https://announcements.asx.com.au/asxpdf/20230809/pdf/05sglsv5rjhgsj.pdf" },
      { label: "Peak Rare Earths annual report, ASX, September 2025", url: "https://announcements.asx.com.au/asxpdf/20250929/pdf/06pv33k00wjc88.pdf" },
    ],
  },
];

/** Sicomines, 2024 terms, $ million a year. Straight line from 0 at $5,200 to 324 at $8,000; 30% more from $12,000. Between 8,000 and 12,000 the sources differ, so the result is a range. */
export function sicomines(copper: number): { low: number; high: number } {
  const base = 324, line = copper <= 5200 ? 0 : copper < 8000 ? (base * (copper - 5200)) / 2800 : copper >= 12000 ? base * 1.3 : null;
  return line === null ? { low: base, high: base * (1 + (0.3 * (copper - 8000)) / 4000) } : { low: line, high: line };
}
/** MP Materials: $ per kg received from (positive) or paid to (negative) the government. The 30% share above the floor starts only when the new plant is at full output. */
export const mpPayment = (price: number, fullOutput: boolean) => (price < 110 ? 110 - price : fullOutput && price > 110 ? -0.3 * (price - 110) : 0);
/** Serra Verde: the least the buyer pays per kg. Above the floor the split of the gain was not found, so only the minimum is known. */
export const serraVerdeMinimum = (price: number) => Math.max(110, price);

/** A country's share of the world total, in percent; null when either figure is missing. */
export const share = (country: number | undefined, world: number | undefined) => (country === undefined || !world ? null : (100 * country) / world);
