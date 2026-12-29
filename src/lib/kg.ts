// Knowledge graph: companies, projects, sites, countries, minerals, investors and the EU CRMA programme, linked by ownership, location,
// production, export restrictions, trade and the library documents that cover them. Built by gold_schema/build_knowledge_graph.py into markets.kg_nodes / kg_edges (+ _ext, _ports); every
// edge carries its source. Pure code (no database) shared by the page (/tools/graph), the chat tool (knowledge_graph) and node tests.

export type KgNode = { id: string; type: string; label: string; detail: string | null; connector?: boolean };
export type KgEdge = { edge_id: number; src: string; rel: string; dst: string; weight: number | null; mineral: string | null; detail: string | null; source: string | null };
export type KgIndex = { nodes: Map<string, KgNode>; out: Map<string, KgEdge[]>; inc: Map<string, KgEdge[]> };
export type Sub = { nodes: KgNode[]; edges: KgEdge[]; truncated: { rel: string; dir: "out" | "in"; shown: number; total: number }[] };

export const TYPES = ["company", "project", "site", "country", "mineral", "investor", "programme", "port", "document"] as const;
export const TYPE_LABEL: Record<string, string> = { company: "Company", project: "Project / asset", site: "USGS-listed site", country: "Country", mineral: "Mineral", investor: "Investor", programme: "Programme", port: "Export port", document: "Library document" };
// [forward wording, reverse wording]
export const REL: Record<string, [string, string]> = {
  owns: ["owns", "owned by"],
  part_of: ["part of", "includes"],
  located_in: ["located in", "hosts"],
  produces: ["produces", "produced at"],
  headquartered_in: ["headquartered in", "home to"],
  works_in: ["works in", "worked in by"],
  designated: ["designated an", "includes"],
  invested_in: ["led a funding round in", "funding led by"],
  produces_share: ["is a top producer of", "has as a top producer"],
  restricts_exports: ["restricts exports of", "export-restricted by"],
  main_supplier_of: ["main supplier of", "mainly supplied by"],
  covers: ["covers", "covered in"],
  ships_through: ["ships through", "ships output of"],
  ships_to: ["ships to", "receives minerals from"],
  exports: ["exports", "exported through"],
};

export function buildIndex(nodes: KgNode[], edges: KgEdge[]): KgIndex {
  const idx: KgIndex = { nodes: new Map(nodes.map((n) => [n.id, n])), out: new Map(), inc: new Map() };
  for (const e of edges) {
    if (!idx.nodes.has(e.src) || !idx.nodes.has(e.dst)) continue;
    (idx.out.get(e.src) ?? idx.out.set(e.src, []).get(e.src)!).push(e);
    (idx.inc.get(e.dst) ?? idx.inc.set(e.dst, []).get(e.dst)!).push(e);
  }
  return idx;
}

export const degree = (idx: KgIndex, id: string) => (idx.out.get(id)?.length ?? 0) + (idx.inc.get(id)?.length ?? 0);

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const TYPE_RANK: Record<string, number> = { country: 0, mineral: 1, company: 2, project: 3, programme: 4, investor: 5, site: 6, port: 7, document: 8 };

/** Find nodes by name: exact, then starts-with, then contains; ties go to countries, minerals and companies, then the better-connected. */
export function search(idx: KgIndex, q: string, limit = 10, type?: string): KgNode[] {
  const n = norm(q);
  if (!n) return [];
  const alias: Record<string, string> = { eu: "country:EU27", "european union": "country:EU27", us: "country:USA", usa: "country:USA", uk: "country:GBR", ree: "mineral:rare_earths", "rare earth": "mineral:rare_earths", pgm: "mineral:pgm", pgms: "mineral:pgm" };
  const scored: { node: KgNode; s: number }[] = [];
  for (const node of idx.nodes.values()) {
    if (type && node.type !== type) continue;
    const l = norm(node.label);
    let s = -1;
    if (alias[n] === node.id) s = 0;
    else if (l === n) s = 1;
    else if (l.startsWith(n + " ") || l.startsWith(n)) s = 2;
    else if (l.split(" ").some((w) => w.startsWith(n))) s = 3;
    else if (n.length >= 3 && l.includes(n)) s = 4;
    if (s >= 0) scored.push({ node, s });
  }
  return scored.sort((a, b) => a.s - b.s || (TYPE_RANK[a.node.type] ?? 9) - (TYPE_RANK[b.node.type] ?? 9) || degree(idx, b.node.id) - degree(idx, a.node.id) || a.node.label.localeCompare(b.node.label)).slice(0, limit).map((x) => x.node);
}

// A parent-company link has no share, so by weight alone it sorted last and was cut: Jiangxi Copper (22 sites) lost SolGold (29 Dec 2026).
const isSubsidiary = (e: KgEdge) => e.rel === "owns" && e.src.startsWith("company:") && e.dst.startsWith("company:");
const subsidiaryFirst = (a: KgEdge, b: KgEdge) => Number(isSubsidiary(b)) - Number(isSubsidiary(a));

/** Neighbourhood of a node: all its links, capped per relation and direction (largest weight first, then the better-connected neighbour). */
export function ego(idx: KgIndex, id: string, opts: { perRel?: number; rels?: string[]; depth2?: boolean } = {}): Sub {
  const perRel = opts.perRel ?? 25;
  const keepRel = (r: string) => !opts.rels || opts.rels.includes(r);
  const edges = new Map<number, KgEdge>();
  const truncated: Sub["truncated"] = [];
  const take = (center: string, cap: number, record: boolean) => {
    for (const dir of ["out", "in"] as const) {
      const list = (dir === "out" ? idx.out.get(center) : idx.inc.get(center)) ?? [];
      const byRel = new Map<string, KgEdge[]>();
      for (const e of list) if (keepRel(e.rel)) (byRel.get(e.rel) ?? byRel.set(e.rel, []).get(e.rel)!).push(e);
      for (const [rel, es] of byRel) {
        const other = (e: KgEdge) => (dir === "out" ? e.dst : e.src);
        const sorted = [...es].sort((a, b) => subsidiaryFirst(a, b) || (b.weight ?? -1) - (a.weight ?? -1) || degree(idx, other(b)) - degree(idx, other(a)));
        sorted.slice(0, cap).forEach((e) => edges.set(e.edge_id, e));
        if (record && sorted.length > cap) truncated.push({ rel, dir, shown: cap, total: sorted.length });
      }
    }
  };
  take(id, perRel, true);
  if (opts.depth2) {
    const first = [...new Set([...edges.values()].map((e) => (e.src === id ? e.dst : e.src)))];
    for (const n of first) if (idx.nodes.get(n)?.type !== "country" && idx.nodes.get(n)?.type !== "mineral") take(n, 6, false);
  }
  const ids = new Set<string>([id]);
  for (const e of edges.values()) { ids.add(e.src); ids.add(e.dst); }
  return { nodes: [...ids].map((i) => idx.nodes.get(i)!).filter(Boolean), edges: [...edges.values()], truncated };
}

// How telling each kind of link is when explaining a connection (ownership and production beat sharing a home country).
const REL_RANK: Record<string, number> = { owns: 4, invested_in: 4, designated: 4, part_of: 4, produces: 3, works_in: 3, produces_share: 3, restricts_exports: 3, located_in: 2, headquartered_in: 2, main_supplier_of: 1, covers: 1, ships_through: 3, ships_to: 2, exports: 2 };

/**
 * Shortest chains of links between two nodes (either direction), best first. Countries, minerals and the EU CRMA programme are hubs that join almost
 * everything (two companies both in Australia, two of its 106 projects), so a chain may pass through at most one of them, and only if no chain avoids them. Among chains of
 * the shortest length, ownership and production links rank above location and trade. A library document is never a stepping stone: two
 * companies in the same report are not thereby connected. Nor is a site flagged connector = false (a general listing naming unrelated
 * operators, e.g. USGS "Kalgoorlie" with Lynas and BHP). Two companies using the same port are not thereby connected either: a port is a
 * stepping stone only from a mine (or the port's owner) to the country at the end of the chain that it ships to, and for a mine only if both
 * links share a mineral. All of these can be an end of a chain.
 */
export function shortestPaths(idx: KgIndex, a: string, b: string, k = 3, maxLen = 6): KgEdge[][] {
  const viaPort = (idx.nodes.get(a)?.type === "country") !== (idx.nodes.get(b)?.type === "country");
  const barred = (id: string) => { const n = idx.nodes.get(id); return n?.type === "document" || n?.connector === false || (n?.type === "port" && !viaPort); };
  // Through a port: only mine -> port -> country with a shared mineral, or owner -> port -> country, and that country is the end of the chain
  const isPort = (id: string) => idx.nodes.get(id)?.type === "port";
  const goods = (e: KgEdge) => (e.mineral ?? "").split(",").filter(Boolean);
  const joins = (x: KgEdge, y: KgEdge) => {
    const [to, other] = x.rel === "ships_to" ? [x, y] : [y, x];
    if (to.rel !== "ships_to" || (to.dst !== a && to.dst !== b)) return false;
    return other.rel === "owns" || (other.rel === "ships_through" && goods(other).some((m) => goods(to).includes(m)));
  };
  const hub = (id: string) => { const t = idx.nodes.get(id)?.type; return t === "country" || t === "mineral" || t === "programme"; };
  for (const allowHubs of [0, 1]) {
    // BFS over (node, hubs used); keep every predecessor on a shortest route
    const key = (id: string, h: number) => `${h}|${id}`;
    const dist = new Map<string, number>([[key(a, 0), 0]]);
    const preds = new Map<string, { from: string; edge: KgEdge }[]>();
    let frontier: { id: string; h: number }[] = [{ id: a, h: 0 }];
    let found = false;
    for (let d = 0; d < maxLen && frontier.length && !found; d++) {
      const next = new Map<string, { id: string; h: number }>();
      for (const { id, h } of frontier) {
        for (const e of [...(idx.out.get(id) ?? []), ...(idx.inc.get(id) ?? [])]) {
          const o = e.src === id ? e.dst : e.src;
          if (o === a || (o !== b && barred(o))) continue;
          if (isPort(id) && id !== a && !preds.get(key(id, h))!.some((p) => joins(p.edge, e))) continue;
          const h2 = h + (hub(o) && o !== b ? 1 : 0);
          if (h2 > allowHubs) continue;
          const ko = key(o, h2);
          const seen = dist.get(ko);
          if (seen !== undefined && seen < d + 1) continue;
          if (seen === undefined) { dist.set(ko, d + 1); if (o !== b) next.set(ko, { id: o, h: h2 }); }
          const list = preds.get(ko) ?? preds.set(ko, []).get(ko)!;
          if (list.length < 60) list.push({ from: key(id, h), edge: e });
          if (o === b) found = true;
        }
      }
      frontier = [...next.values()];
    }
    if (!found) continue;
    const ends = [...dist.keys()].filter((x) => x.endsWith(`|${b}`)).sort((x, y) => dist.get(x)! - dist.get(y)!);
    const best = dist.get(ends[0])!;
    const out: KgEdge[][] = [];
    const walk = (st: string, acc: KgEdge[]) => {
      if (out.length >= 300) return;
      if (st === key(a, 0)) { out.push([...acc].reverse()); return; }
      for (const p of preds.get(st) ?? []) { const y = acc[acc.length - 1]; const mid = st.slice(st.indexOf("|") + 1); if (y && isPort(mid) && !joins(p.edge, y)) continue; acc.push(p.edge); walk(p.from, acc); acc.pop(); }
    };
    for (const e of ends.filter((x) => dist.get(x) === best)) walk(e, []);
    const score = (p: KgEdge[]) => p.reduce((s2, e) => s2 + (REL_RANK[e.rel] ?? 1) + (e.weight ? Math.min(1, e.weight / 100) : 0), 0);
    out.sort((x, y) => score(y) - score(x));
    const res: KgEdge[][] = [];
    const mids = new Set<string>();
    for (const p of out) {
      const mid = p.map((e) => `${e.src}>${e.dst}`).slice(0, -1).join(",") + p.map((e) => e.rel).join(",");
      if (mids.has(mid)) continue;
      mids.add(mid); res.push(p);
      if (res.length >= k) break;
    }
    return res;
  }
  return [];
}

export const shortestPath = (idx: KgIndex, a: string, b: string, maxLen = 6): KgEdge[] | null => shortestPaths(idx, a, b, 1, maxLen)[0] ?? null;

/** One link in words, read from the given node's side. */
export function edgeText(idx: KgIndex, e: KgEdge, from: string): string {
  const fwd = e.src === from;
  const other = idx.nodes.get(fwd ? e.dst : e.src)?.label ?? (fwd ? e.dst : e.src);
  const me = idx.nodes.get(from)?.label ?? from;
  const [f, r] = REL[e.rel] ?? [e.rel, `${e.rel} (reverse)`];
  const min = e.rel === "main_supplier_of" && e.mineral ? ` for ${idx.nodes.get(`mineral:${e.mineral}`)?.label.toLowerCase() ?? e.mineral}` : "";
  return `${me} ${fwd ? f : r} ${other}${min}${e.detail ? ` (${e.detail})` : ""}`;
}

/** Statements about a node: its links grouped by relation, each with how many there are and the first few by weight. */
export function describe(idx: KgIndex, id: string, perRel = 8): string[] {
  const n = idx.nodes.get(id);
  if (!n) return [];
  const out: string[] = [`${n.label} (${TYPE_LABEL[n.type] ?? n.type}${n.detail ? `; ${n.detail}` : ""}): ${degree(idx, id)} links in the graph.`];
  for (const dir of ["out", "in"] as const) {
    const list = (dir === "out" ? idx.out.get(id) : idx.inc.get(id)) ?? [];
    const byRel = new Map<string, KgEdge[]>();
    for (const e of list) (byRel.get(e.rel) ?? byRel.set(e.rel, []).get(e.rel)!).push(e);
    for (const [rel, es] of byRel) {
      const words = (REL[rel] ?? [rel, rel])[dir === "out" ? 0 : 1];
      const other = (e: KgEdge) => idx.nodes.get(dir === "out" ? e.dst : e.src)?.label ?? "";
      const sorted = [...es].sort((a, b) => subsidiaryFirst(a, b) || (b.weight ?? -1) - (a.weight ?? -1) || other(a).localeCompare(other(b)));
      const items = sorted.slice(0, perRel).map((e) => `${other(e)}${e.rel === "main_supplier_of" && e.mineral ? ` - ${idx.nodes.get(`mineral:${e.mineral}`)?.label.toLowerCase() ?? e.mineral}` : ""}${isSubsidiary(e) && dir === "out" ? " (subsidiary)" : e.detail ? ` (${e.detail})` : ""}`);
      out.push(`${words[0].toUpperCase()}${words.slice(1)} (${es.length}): ${items.join("; ")}${es.length > perRel ? `; and ${es.length - perRel} more` : ""}.`);
    }
  }
  return out;
}

export const sourcesOf = (edges: KgEdge[]) => [...new Set(edges.flatMap((e) => (e.source ?? "").split("; ")).filter(Boolean))].sort();
