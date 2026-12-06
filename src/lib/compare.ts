// Policy and source comparison. Two parts, both pure code (no database) shared by the page (/tools/compare), the chat tool
// (compare_sources) and node tests:
//  1. Source comparison: USGS Mineral Commodity Summaries 2026 (2025 estimates) against IEA Global Critical Minerals Outlook 2026 (2025 base
//     year) for the same mineral and stage - country shares and world totals side by side, with where and why they differ.
//  2. Policy comparison: national critical-mineral lists (markets.critical_mineral_lists, transcribed from the official documents in the
//     library, each row with its document) as a mineral x list matrix, with what is on every list and what only one jurisdiction lists.

// ---------------------------------------------------------------------------------------------------------------- 1. sources
export type UsgsRow = { commodity: string; stage: string; data_year: number; iso3: string | null; country: string; value: number | null; share: number | null; row_kind: string; unit: string; flags: string | null };
export type IeaRow = { mineral: string; stage: string; iso3: string | null; country: string; row_kind: string; value: number };

export const SOURCE_PAIRS: { key: string; label: string; iea: [string, string]; usgs: [string, string]; note?: string }[] = [
  { key: "copper-mining", label: "Copper mining", iea: ["Copper", "Mining"], usgs: ["Copper", "mine_production"] },
  { key: "copper-refining", label: "Copper refining", iea: ["Copper", "Refining"], usgs: ["Copper", "refinery_production"] },
  { key: "cobalt-mining", label: "Cobalt mining", iea: ["Cobalt", "Mining"], usgs: ["Cobalt", "mine_production"] },
  { key: "lithium-mining", label: "Lithium mining", iea: ["Lithium", "Mining"], usgs: ["Lithium", "mine_production"], note: "USGS withholds US lithium output (company data) and leaves it out of its world total; the IEA estimates every producer." },
  { key: "nickel-mining", label: "Nickel mining", iea: ["Nickel", "Mining"], usgs: ["Nickel", "mine_production"] },
  { key: "graphite-mining", label: "Natural graphite mining", iea: ["Graphite", "Mining (natural)"], usgs: ["Graphite (Natural)", "mine_production"] },
  { key: "ree-mining", label: "Rare-earth mining", iea: ["Magnet rare earth elements", "Mining"], usgs: ["Rare Earths", "mine_production"], note: "Different measures: USGS counts all rare-earth oxide mined; the IEA counts only the magnet rare earths (Nd, Pr, Dy, Tb). So tonnes are not comparable, and shares differ partly for that reason: ionic-clay output from Myanmar and Laos carries more of the heavy magnet rare earths." },
];

const NAME: Record<string, string> = { COD: "DR Congo", MMR: "Myanmar", KOR: "South Korea", LAO: "Laos", RUS: "Russia", USA: "United States", VNM: "Vietnam", IRN: "Iran", TZA: "Tanzania", PRK: "North Korea", BOL: "Bolivia", VEN: "Venezuela", TUR: "Türkiye", GBR: "United Kingdom", CZE: "Czechia" };

export type ShareRow = { iso3: string; country: string; usgsPct: number | null; ieaPct: number | null; usgsKt: number | null; ieaKt: number | null; diffPts: number | null };
export type SourceCompare = {
  key: string; label: string; note?: string; usgsYear: number; usgsWorldKt: number; ieaWorldKt: number; worldDiffPct: number;
  rows: ShareRow[]; dissimilarityPts: number; sameLeader: boolean; usgsLeader: string; ieaLeader: string; withheld: string[]; flags: string | null;
};

const r1 = (x: number) => Math.round(x * 10) / 10;

export function compareSources(usgs: UsgsRow[], iea: IeaRow[]): SourceCompare[] {
  const out: SourceCompare[] = [];
  for (const p of SOURCE_PAIRS) {
    const u = usgs.filter((r) => r.commodity === p.usgs[0] && r.stage === p.usgs[1]);
    const i = iea.filter((r) => r.mineral === p.iea[0] && r.stage === p.iea[1]);
    if (!u.length || !i.length) continue;
    const toKt = (r: UsgsRow) => (r.value === null ? null : /thousand/i.test(r.unit) ? r.value : r.value / 1000);
    const uListed = u.filter((r) => r.row_kind === "listed" && r.iso3);
    const uWorld = u.filter((r) => r.row_kind !== "withheld").reduce((a, r) => a + (toKt(r) ?? 0), 0); // listed countries plus 'other countries'
    const iCountries = i.filter((r) => r.row_kind === "country" && r.iso3);
    const iWorld = i.find((r) => r.row_kind === "total")?.value ?? iCountries.reduce((a, r) => a + r.value, 0);
    const isos = new Set([...uListed.map((r) => r.iso3!), ...iCountries.map((r) => r.iso3!)]);
    const rows: ShareRow[] = [...isos].map((iso) => {
      const a = uListed.find((r) => r.iso3 === iso), b = iCountries.find((r) => r.iso3 === iso);
      const uKt = a ? toKt(a) : null;
      const uPct = a?.share ?? (uKt !== null && uWorld > 0 ? (100 * uKt) / uWorld : null);
      const iPct = b && iWorld > 0 ? (100 * b.value) / iWorld : null;
      return { iso3: iso, country: NAME[iso] ?? b?.country ?? a!.country, usgsPct: uPct === null ? null : r1(uPct), ieaPct: iPct === null ? null : r1(iPct), usgsKt: uKt === null ? null : r1(uKt), ieaKt: b ? r1(b.value) : null, diffPts: uPct !== null && iPct !== null ? r1(iPct - uPct) : null };
    }).sort((x, y) => Math.max(y.usgsPct ?? 0, y.ieaPct ?? 0) - Math.max(x.usgsPct ?? 0, x.ieaPct ?? 0));
    // share-weighted disagreement over countries both name (half the sum of absolute differences, in points)
    const both = rows.filter((r) => r.diffPts !== null);
    const dis = r1(both.reduce((a, r) => a + Math.abs(r.diffPts!), 0) / 2);
    const uLead = [...rows].sort((x, y) => (y.usgsPct ?? -1) - (x.usgsPct ?? -1))[0], iLead = [...rows].sort((x, y) => (y.ieaPct ?? -1) - (x.ieaPct ?? -1))[0];
    out.push({
      key: p.key, label: p.label, note: p.note, usgsYear: u[0].data_year, usgsWorldKt: r1(uWorld), ieaWorldKt: r1(iWorld), worldDiffPct: uWorld > 0 ? r1((100 * iWorld) / uWorld - 100) : 0,
      rows, dissimilarityPts: dis, sameLeader: uLead.iso3 === iLead.iso3, usgsLeader: uLead.country, ieaLeader: iLead.country,
      withheld: u.filter((r) => r.row_kind === "withheld").map((r) => r.country), flags: u.find((r) => r.flags)?.flags ?? null,
    });
  }
  return out;
}

const kt = (x: number) => (x >= 1000 ? `${(x / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mt` : `${x.toLocaleString("en-US", { maximumFractionDigits: x < 10 ? 1 : 0 })} kt`);

export function sourceStatements(cs: SourceCompare[]): string[] {
  const out: string[] = [];
  const sorted = [...cs].sort((a, b) => a.dissimilarityPts - b.dissimilarityPts);
  out.push(`Closest agreement on country shares: ${sorted.slice(0, 3).map((c) => `${c.label.toLowerCase()} (${c.dissimilarityPts} points apart)`).join(", ")}. Furthest apart: ${sorted.slice(-2).map((c) => `${c.label.toLowerCase()} (${c.dissimilarityPts} points)`).join(", ")}.`);
  for (const c of [...cs].sort((a, b) => b.dissimilarityPts - a.dissimilarityPts)) {
    const big = c.rows.filter((r) => r.diffPts !== null && Math.abs(r.diffPts) >= 3).sort((a, b) => Math.abs(b.diffPts!) - Math.abs(a.diffPts!)).slice(0, 3);
    const uOnly = c.rows.filter((r) => r.usgsPct !== null && r.ieaPct === null && r.usgsPct >= 2);
    const iOnly = c.rows.filter((r) => r.ieaPct !== null && r.usgsPct === null && r.ieaPct >= 2);
    out.push(`${c.label}: world total ${kt(c.usgsWorldKt)} (USGS) vs ${kt(c.ieaWorldKt)} (IEA), ${c.worldDiffPct > 0 ? "+" : ""}${c.worldDiffPct}%; largest producer ${c.sameLeader ? `${c.usgsLeader} in both` : `${c.usgsLeader} (USGS) vs ${c.ieaLeader} (IEA)`}${big.length ? `; biggest share gaps ${big.map((r) => `${r.country} ${r.usgsPct}% vs ${r.ieaPct}%`).join(", ")}` : "; shares within 3 points"}${iOnly.length ? `; named by the IEA but not listed by USGS: ${iOnly.map((r) => `${r.country} (${r.ieaPct}%)`).join(", ")}` : ""}${uOnly.length ? `; listed by USGS but inside the IEA's 'rest of world': ${uOnly.map((r) => `${r.country} (${r.usgsPct}%)`).join(", ")}` : ""}${c.withheld.length ? `; USGS withholds ${c.withheld.join(", ")}` : ""}.${c.note ? ` ${c.note}` : ""}`);
  }
  out.push("Why sources differ: different estimates of the same year (USGS figures for 2025 are preliminary estimates), what is counted (contained metal vs product, which rare earths), countries withheld or grouped into 'other', and revisions. Where they disagree, quote both and say which you use.");
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- 2. policy lists
export type ListRow = { jurisdiction: string; list: string; year: number; document_id: number | null; page: number | null; mineral_key: string; element: string | null; as_published: string; doc_title?: string | null };
export type ListInfo = { id: string; jurisdiction: string; list: string; year: number; document_id: number | null; doc_title: string | null; count: number };
export type ListMatrix = { lists: ListInfo[]; minerals: { key: string; on: string[]; published: Record<string, string[]> }[] };

export const listId = (r: { jurisdiction: string; list: string }) => `${r.jurisdiction} | ${r.list}`;

/** Mineral x list matrix. Individual rare earths listed separately count once, as rare_earths (the elements are kept in 'published'). */
export function listMatrix(rows: ListRow[]): ListMatrix {
  const lists = new Map<string, ListInfo>();
  const mins = new Map<string, { on: Set<string>; published: Record<string, string[]> }>();
  for (const r of rows) {
    const id = listId(r);
    if (!lists.has(id)) lists.set(id, { id, jurisdiction: r.jurisdiction, list: r.list, year: r.year, document_id: r.document_id, doc_title: r.doc_title ?? null, count: 0 });
    lists.get(id)!.count += 1;
    const m = mins.get(r.mineral_key) ?? mins.set(r.mineral_key, { on: new Set(), published: {} }).get(r.mineral_key)!;
    m.on.add(id);
    (m.published[id] ??= []).push(r.as_published);
  }
  const L = [...lists.values()].sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction) || a.list.localeCompare(b.list));
  const M = [...mins.entries()].map(([key, v]) => ({ key, on: [...v.on], published: v.published })).sort((a, b) => b.on.length - a.on.length || a.key.localeCompare(b.key));
  return { lists: L, minerals: M };
}

export const mineralName = (k: string) => ({ rare_earths: "Rare earths", pgm: "Platinum group metals", high_purity_alumina: "High-purity alumina", coking_coal: "Coking coal" } as Record<string, string>)[k] ?? k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** Statements comparing the lists; 'critical' lists exclude the EU strategic and Australia strategic lists, which are narrower or different in kind. */
export function listStatements(m: ListMatrix, only?: string[]): string[] {
  const lists = only ? m.lists.filter((l) => only.includes(l.id)) : m.lists;
  const ids = new Set(lists.map((l) => l.id));
  const jur = [...new Set(lists.map((l) => l.jurisdiction))];
  const byJur = (key: string) => new Set(m.minerals.find((x) => x.key === key)?.on.filter((i) => ids.has(i)).map((i) => i.split(" | ")[0]) ?? []);
  const rows = m.minerals.map((x) => ({ key: x.key, j: byJur(x.key) })).filter((x) => x.j.size);
  const all = rows.filter((x) => x.j.size === jur.length).map((x) => mineralName(x.key));
  const out: string[] = [];
  out.push(`${lists.length} lists from ${jur.length} jurisdictions (${jur.join(", ")}): ${lists.map((l) => `${l.jurisdiction} ${l.list} (${l.year}, ${l.count} entries${l.doc_title ? `; source: ${l.doc_title}` : ""})`).join("; ")}. A jurisdiction counts as listing a mineral if any of its lists does.`);
  out.push(all.length ? `On every jurisdiction's lists (${all.length}): ${all.join(", ")}.` : "No mineral is on every jurisdiction's lists.");
  const most = rows.filter((x) => x.j.size === jur.length - 1).map((x) => `${mineralName(x.key)} (not ${jur.filter((j) => !x.j.has(j)).join(", ")})`);
  if (most.length) out.push(`On all but one: ${most.join("; ")}.`);
  for (const j of jur) {
    const solo = rows.filter((x) => x.j.size === 1 && x.j.has(j)).map((x) => mineralName(x.key));
    if (solo.length) out.push(`Only ${j} lists: ${solo.join(", ")}.`);
  }
  out.push("Lists differ in purpose (national security, energy transition, what partners want to buy), method and date, and in how they group elements (rare earths and platinum group metals as a group or one by one); being on a list says a government sees supply risk and importance, not that a shortage is expected.");
  return out;
}
