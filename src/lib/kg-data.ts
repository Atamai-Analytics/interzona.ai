import { runReadOnlyQuery } from "@/lib/db";
import type { Dataset, Evidence } from "@/lib/types";
import { buildIndex, search, ego, shortestPaths, describe, edgeText, sourcesOf, TYPE_LABEL, type KgEdge, type KgIndex, type KgNode } from "@/lib/kg";

// Server side of the knowledge graph (/tools/graph, /api/graph) and the knowledge_graph chat tool. The whole graph (about 3,100 nodes and
// 8,600 edges, markets.kg_nodes / kg_edges plus the document side tables kg_nodes_ext / kg_edges_ext and the port side tables kg_nodes_ports / kg_edges_ports, built by gold_schema/build_knowledge_graph.py) is held in memory for 10 minutes.

export const KG_NOTE = "Links come from the platform's own tables, each with its source: company reports for projects and ownership, USGS for listed sites and production shares, the OECD export-restriction inventory (2024), CEPII BACI trade 2022-24, EU CRMA decisions and funding announcements. Port links (USGS, 2016) cover Latin America and the Caribbean only and describe about 2010-2016, not today: give the period; mines sharing a port are not thereby connected. Document links show which library documents a record cites or is filed under; they are not a business relationship. Licensed Stratellar records are not used. A missing link means it is not recorded here, not that it does not exist.";

let cache: { at: number; idx: KgIndex } | null = null;
export async function loadGraph(): Promise<KgIndex> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.idx;
  const nodes = (await runReadOnlyQuery(`SELECT id, type, label, detail, connector FROM markets.kg_nodes UNION ALL SELECT id, type, label, detail, connector FROM markets.kg_nodes_ext UNION ALL SELECT id, type, label, detail, connector FROM markets.kg_nodes_ports`, 10000)).rows as unknown as KgNode[];
  const edges = (await runReadOnlyQuery(`SELECT edge_id, src, rel, dst, weight::float AS weight, mineral, detail, source FROM markets.kg_edges UNION ALL SELECT edge_id, src, rel, dst, weight::float, mineral, detail, source FROM markets.kg_edges_ext UNION ALL SELECT edge_id, src, rel, dst, weight::float, mineral, detail, source FROM markets.kg_edges_ports`, 20000)).rows as unknown as KgEdge[];
  cache = { at: Date.now(), idx: buildIndex(nodes, edges) };
  return cache.idx;
}

export function resolve(idx: KgIndex, q: string): KgNode | null {
  const s = q.trim();
  if (!s) return null;
  if (idx.nodes.has(s)) return idx.nodes.get(s)!;
  const m = s.match(/^(company|project|site|country|mineral|investor|programme|port|document):(.+)$/);
  if (m) return search(idx, m[2], 1, m[1])[0] ?? null;
  // a name never resolves to a document by itself: a report titled "Savannah Resources - ..." is not the company
  return search(idx, s, 40).find((n) => n.type !== "document") ?? null;
}

/** Library documents whose title carries a name that is not an entity in the graph. */
const docsNamed = (idx: KgIndex, q: string) => {
  const d = search(idx, q, 5, "document");
  return d.length ? ` Library documents with that name in the title (documents only, no ownership or other links recorded for it): ${d.map((n) => `${n.label} (${n.detail})`).join("; ")}.` : "";
};

type Out = { content: string; datasets: Dataset[]; evidence: Evidence[] };

export async function knowledgeGraph(input: Record<string, unknown>): Promise<Out> {
  const idx = await loadGraph();
  const aIn = String(input.entity ?? input.name ?? "").trim();
  const bIn = String(input.related_to ?? input.target ?? "").trim();
  const a = resolve(idx, aIn);
  if (!a) return { content: `Nothing called "${aIn}" is in the knowledge graph (companies, projects, USGS-listed sites, countries, minerals, investors, Latin American and African export ports, the EU CRMA programme, library documents). Try another spelling, or use company_assets / run_sql.${docsNamed(idx, aIn)}`, datasets: [], evidence: [] };
  const alts = search(idx, aIn, 4).filter((n) => n.id !== a.id).map((n) => `${n.label} (${TYPE_LABEL[n.type]})`);
  if (bIn) {
    const b = resolve(idx, bIn);
    if (!b) return { content: `Found ${a.label}, but nothing called "${bIn}" is in the knowledge graph.${docsNamed(idx, bIn)}`, datasets: [], evidence: [] };
    const routes = shortestPaths(idx, a.id, b.id, 3);
    const words = (p: KgEdge[]) => { const st: string[] = []; let cur = a.id; for (const e of p) { st.push(edgeText(idx, e, cur)); cur = e.src === cur ? e.dst : e.src; } return st; };
    const path = routes[0] ?? null;
    const steps = path ? words(path) : [];
    const others = routes.slice(1).map((p) => words(p).join(" -> "));
    const page = `/tools/graph?id=${encodeURIComponent(a.id)}&to=${encodeURIComponent(b.id)}`;
    return {
      content: JSON.stringify({ include_this_link_in_the_answer: `[Knowledge graph: ${a.label} to ${b.label}](${page})`, from: a.label, to: b.label, connected: !!path, steps: path ? steps : [], other_routes_same_length: others, statement: path ? `${a.label} and ${b.label} are linked in ${path.length} step${path.length > 1 ? "s" : ""}: ${steps.join(" -> ")}.` : `No chain of up to six recorded links joins ${a.label} and ${b.label} (paths through more than one country, mineral or EU programme are not counted, nor are shared documents: almost everything shares one).`, note: KG_NOTE, sources: sourcesOf(routes.flat()) }),
      datasets: path ? [{ id: "kg-path-" + Date.now().toString(36), title: `How ${a.label} connects to ${b.label}`, columns: ["Step", "Link", "Source"], rows: path.map((e, i) => [i + 1, steps[i], e.source]) }] : [],
      evidence: sourcesOf(path ?? []).map((s) => ({ kind: "data", label: s, detail: "knowledge graph link" }) as Evidence),
    };
  }
  const sub = ego(idx, a.id, { perRel: 40 });
  const page = `/tools/graph?id=${encodeURIComponent(a.id)}`;
  return {
    content: JSON.stringify({ include_this_link_in_the_answer: `[Knowledge graph: ${a.label}](${page})`, entity: a.label, type: TYPE_LABEL[a.type], other_matches: alts, statements: describe(idx, a.id, 12), note: KG_NOTE, sources: sourcesOf(sub.edges) }),
    datasets: [{ id: "kg-" + Date.now().toString(36), title: `${a.label}: links in the knowledge graph`, columns: ["Link", "Source"], rows: sub.edges.map((e) => [edgeText(idx, e, e.src === a.id || e.dst === a.id ? a.id : e.src), e.source]) }],
    evidence: sourcesOf(sub.edges).slice(0, 8).map((s) => ({ kind: "data", label: s, detail: "knowledge graph link" }) as Evidence),
  };
}
