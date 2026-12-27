// Relations between an importer and its suppliers for the supply-risk tool: Global Geopolitical Events Database v1.1 (Fan, Wo and Xiang), one score a
// year per country pair, -1 hostile to +1 cooperative, 1950-2024. Pure code (no database). The score is shown beside the production and trade shares and
// never enters a ranking or another index. The cut-offs are Interzona's: 0 is the scale's own midpoint, 0.3 is just above the median pair in 2024 (0.26).
export const REL_YEAR = 2024, REL_BEFORE = 2019, FRIENDLY = 0.3;
export type RelRow = { partner: string; buyer: string; year: number; score: number };
export type Rel = { score: number; before: number | null; min: number; max: number; n: number };

const r2 = (x: number) => { const v = Math.round(x * 100) / 100; return v === 0 ? 0 : v; };
/** Score toward each partner; for a bloc, the plain average over its members, with the lowest and highest. */
export function relations(rows: RelRow[]): Map<string, Rel> {
  const by = new Map<string, { now: number[]; was: number[] }>();
  for (const r of rows) {
    if (r.partner === r.buyer) continue;
    const e = by.get(r.partner) ?? { now: [], was: [] };
    if (r.year === REL_YEAR) e.now.push(r.score); else if (r.year === REL_BEFORE) e.was.push(r.score);
    by.set(r.partner, e);
  }
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  return new Map([...by].filter(([, e]) => e.now.length).map(([k, e]) => [k, { score: r2(mean(e.now)), before: e.was.length ? r2(mean(e.was)) : null, min: r2(Math.min(...e.now)), max: r2(Math.max(...e.now)), n: e.now.length }]));
}
export const band = (s: number): "strained" | "mixed" | "friendly" => (s < 0 ? "strained" : s < FRIENDLY ? "mixed" : "friendly");
export const signed = (s: number) => (s > 0 ? "+" : s < 0 ? "−" : "") + Math.abs(s).toFixed(2);

type Prod = { country: string; iso3: string; share: number };
/** One sentence: share of world supply by band of relations with the buyer. The buyer's own output and unscored producers are listed apart. */
export function relationsStatement(buyer: string, own: string[], stage: string, producers: Prod[], rel: Map<string, Rel>): string | null {
  const other = producers.filter((p) => !own.includes(p.iso3)), scored = other.filter((p) => rel.has(p.iso3));
  if (!scored.length) return null;
  const sum = (v: Prod[]) => Math.round(v.reduce((a, p) => a + p.share, 0) * 10) / 10;
  const part = (b: string, label: string) => {
    const v = scored.filter((p) => band(rel.get(p.iso3)!.score) === b);
    return v.length ? `${sum(v)}% from producers with ${label} (${v.slice(0, 4).map((p) => { const e = rel.get(p.iso3)!; return `${p.country} ${sum([p])}% of supply, score ${signed(e.score)}${e.before !== null && Math.abs(e.score - e.before) >= 0.1 ? `, ${signed(e.before)} in ${REL_BEFORE}` : ""}${e.n > 1 && p.share >= 5 ? `, members from ${signed(e.min)} to ${signed(e.max)}` : ""}`; }).join("; ")}${v.length > 4 ? `; ${v.length - 4} more` : ""})` : "";
  };
  const home = sum(producers.filter((p) => own.includes(p.iso3))), none = other.filter((p) => !rel.has(p.iso3));
  const close = scored.filter((p) => { const s = rel.get(p.iso3)!.score; return p.share >= 5 && (Math.abs(s) < 0.05 || Math.abs(s - FRIENDLY) < 0.05); });
  return `Relations with ${buyer}, ${stage} (${REL_YEAR} research estimate, -1 hostile to +1 cooperative): ${[part("strained", "strained relations, below 0"), part("mixed", `mixed relations, 0 to ${FRIENDLY}`), part("friendly", `friendly relations, ${FRIENDLY} or more`)].filter(Boolean).join("; ")}` +
    `${home > 0 ? `; ${home}% is produced at home` : ""}${none.length ? `; no score for ${none.slice(0, 4).map((p) => p.country).join(", ")}` : ""}.${close.length ? ` Close calls, within 0.05 of a cut-off: ${close.map((p) => `${p.country} ${signed(rel.get(p.iso3)!.score)}`).join(", ")}.` : ""} These are shares of world supply, not of what the importer buys.`;
}
export const REL_NOTE = `Relations scores come from the Global Geopolitical Events Database v1.1 (Fan, Wo and Xiang, 2025), a research estimate: a language model collected the events, and each year's score remembers past years. They end in ${REL_YEAR}, so later tariffs and export controls are not in them. ` +
  "For the EU the score is a plain average over the 27 members, which often differ widely. Good relations do not mean secure supply: friendly producers also restrict exports. The score is shown beside the other figures and is not part of the risk score; the below 0 / 0.3 cut-offs are Interzona's.";
