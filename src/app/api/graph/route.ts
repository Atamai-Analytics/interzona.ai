import { NextResponse } from "next/server";
import { loadGraph, resolve, KG_NOTE } from "@/lib/kg-data";
import { search, ego, shortestPaths, describe, sourcesOf, degree } from "@/lib/kg";

export const dynamic = "force-dynamic";

// Knowledge graph for /tools/graph: ?q= search, ?id= neighbourhood (&rels=a,b &more=1 for a second ring), ?id=&to= shortest chain.
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const idx = await loadGraph();
    const q = (u.searchParams.get("q") ?? "").slice(0, 80);
    if (q) return NextResponse.json({ results: search(idx, q, 12).map((n) => ({ ...n, degree: degree(idx, n.id) })) });
    const a = resolve(idx, (u.searchParams.get("id") ?? "").slice(0, 120));
    if (!a) return NextResponse.json({ error: "Not found in the knowledge graph." }, { status: 404 });
    const toIn = (u.searchParams.get("to") ?? "").slice(0, 120);
    if (toIn) {
      const b = resolve(idx, toIn);
      const routes = b ? shortestPaths(idx, a.id, b.id, 3) : [];
      const path = routes[0] ?? [];
      const ids = new Set<string>([a.id, ...(b ? [b.id] : [])]);
      for (const e of routes.flat()) { ids.add(e.src); ids.add(e.dst); }
      return NextResponse.json({ center: a, target: b, path, alternatives: routes.slice(1), nodes: [...ids].map((i) => idx.nodes.get(i)), edges: path, sources: sourcesOf(routes.flat()), note: KG_NOTE });
    }
    const rels = (u.searchParams.get("rels") ?? "").split(",").filter(Boolean);
    const sub = ego(idx, a.id, { perRel: 25, rels: rels.length ? rels : undefined, depth2: u.searchParams.get("more") === "1" });
    return NextResponse.json({ center: a, ...sub, degrees: Object.fromEntries(sub.nodes.map((n) => [n.id, degree(idx, n.id)])), statements: describe(idx, a.id, 10), sources: sourcesOf(sub.edges), note: KG_NOTE });
  } catch (e) {
    console.error("[graph] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The knowledge graph could not be loaded." }, { status: 503 });
  }
}
