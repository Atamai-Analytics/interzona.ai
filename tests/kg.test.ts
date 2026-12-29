// Tests for the knowledge graph (src/lib/kg.ts) on a fixture from markets.kg_nodes / kg_edges. Run: node --test tests/kg.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, search, ego, shortestPath, describe, edgeText } from "../src/lib/kg.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/kg.json", import.meta.url), "utf8"));
const idx = buildIndex(f.nodes, f.edges);
const lynas = search(idx, "Lynas")[0];

test("search: company by name, aliases for the EU and rare earths", () => {
  assert.equal(lynas.type, "company");
  assert.match(lynas.label, /^Lynas/);
  assert.equal(search(idx, "rare earth")[0].id, "mineral:rare_earths");
  assert.equal(search(idx, "china")[0].id, "country:CHN");
});

test("ego: links are capped per relation and the cap is reported", () => {
  const s = ego(idx, "mineral:rare_earths", { perRel: 5 });
  const byRel = new Map<string, number>();
  for (const e of s.edges) byRel.set(`${e.rel}|${e.dst === "mineral:rare_earths" ? "in" : "out"}`, (byRel.get(`${e.rel}|${e.dst === "mineral:rare_earths" ? "in" : "out"}`) ?? 0) + 1);
  for (const v of byRel.values()) assert.ok(v <= 5);
  assert.ok(s.truncated.some((t) => t.rel === "produces" && t.total > 5));
  for (const e of s.edges) assert.ok(s.nodes.some((n) => n.id === e.src) && s.nodes.some((n) => n.id === e.dst));
});

test("ego: production shares come first (largest weight)", () => {
  const s = ego(idx, "mineral:rare_earths", { perRel: 1, rels: ["produces_share"] });
  assert.equal(s.edges.length, 1);
  assert.equal(s.edges[0].src, "country:CHN");
});

test("shortest path joins two rare-earth companies as a connected chain", () => {
  const mp = search(idx, "MP Materials")[0];
  const p = shortestPath(idx, lynas.id, mp.id)!;
  assert.ok(p && p.length >= 2);
  let cur = lynas.id;
  for (const e of p) { assert.ok(e.src === cur || e.dst === cur); cur = e.src === cur ? e.dst : e.src; }
  assert.equal(cur, mp.id);
});

test("describe and edge wording", () => {
  const d = describe(idx, lynas.id).join(" ");
  assert.match(d, /Owns \(\d+\)/);
  const r = idx.out.get("country:CHN")!.find((e) => e.rel === "restricts_exports" && e.dst === "mineral:rare_earths")!;
  assert.match(edgeText(idx, r, "country:CHN"), /^China restricts exports of Rare earths/);
  assert.match(edgeText(idx, r, "mineral:rare_earths"), /^Rare earths export-restricted by China/);
});

test("several shortest chains, the production / ownership one first", async () => {
  const { shortestPaths } = await import("../src/lib/kg.ts");
  const mp = search(idx, "MP Materials")[0];
  const ps = shortestPaths(idx, mp.id, "country:CHN", 3);
  assert.ok(ps.length >= 1);
  assert.ok(ps.every((p) => p.length === ps[0].length));
  assert.ok(ps[0].some((e) => e.dst === "mineral:rare_earths" || e.src === "mineral:rare_earths"), JSON.stringify(ps[0].map((e) => e.rel)));
});

// Documents and "part of" links (side tables), on a small hand-made graph.
const small = buildIndex(
  [["company:1", "company", "Alpha Mining"], ["company:2", "company", "Beta Metals"], ["project:1", "project", "North Mine"], ["site:9", "site", "North Smelter"], ["document:5", "document", "Alpha and Beta - Joint Review"]].map(([id, type, label]) => ({ id, type, label, detail: null })),
  [["company:1", "owns", "project:1"], ["site:9", "part_of", "project:1"], ["document:5", "covers", "company:1"], ["document:5", "covers", "company:2"]].map(([src, rel, dst], i) => ({ edge_id: i + 1, src, rel, dst, weight: null, mineral: null, detail: null, source: "test" })),
);

test("paths: sharing a document does not connect two companies, but a document can be an end of a chain", () => {
  assert.equal(shortestPath(small, "company:1", "company:2"), null);
  assert.deepEqual(shortestPath(small, "document:5", "project:1")!.map((e) => e.rel), ["covers", "owns"]);
  assert.deepEqual(shortestPath(small, "company:1", "site:9")!.map((e) => e.rel), ["owns", "part_of"]);
});

test("search: an entity outranks a document that starts the same way; wording reads both ways", () => {
  assert.equal(search(small, "Alpha")[0].id, "company:1");
  assert.equal(edgeText(small, small.out.get("site:9")![0], "project:1"), "North Mine includes North Smelter");
  assert.equal(edgeText(small, small.out.get("document:5")![0], "company:1"), "Alpha Mining covered in Alpha and Beta - Joint Review");
});

test("paths: at most one hub, and the EU programme counts as one", () => {
  const g = buildIndex(
    [["company:1", "company"], ["project:1", "project"], ["programme:eu_crma", "programme"], ["project:2", "project"], ["mineral:x", "mineral"], ["company:2", "company"]].map(([id, type]) => ({ id, type, label: id, detail: null })),
    [["company:1", "owns", "project:1"], ["project:1", "designated", "programme:eu_crma"], ["project:2", "designated", "programme:eu_crma"], ["project:2", "produces", "mineral:x"], ["company:2", "works_in", "mineral:x"]].map(([src, rel, dst], i) => ({ edge_id: i + 1, src, rel, dst, weight: null, mineral: null, detail: null, source: "test" })),
  );
  assert.equal(shortestPath(g, "company:1", "company:2"), null);
  assert.equal(shortestPath(g, "company:1", "project:2")!.length, 3);
});

test("paths: a general listing (connector false) never joins two companies, but stays linked to each", () => {
  const nodes = [["company:1", "company"], ["company:2", "company"], ["site:1", "site"]].map(([id, type]) => ({ id, type, label: id, detail: null, connector: id !== "site:1" }));
  const edges = [["company:1", "owns", "site:1"], ["company:2", "owns", "site:1"]].map(([src, rel, dst], i) => ({ edge_id: i + 1, src, rel, dst, weight: null, mineral: null, detail: null, source: "test" }));
  assert.equal(shortestPath(buildIndex(nodes, edges), "company:1", "company:2"), null);
  assert.equal(shortestPath(buildIndex(nodes, edges), "company:1", "site:1")!.length, 1);
  assert.equal(shortestPath(buildIndex(nodes.map((n) => ({ ...n, connector: true })), edges), "company:1", "company:2")!.length, 2);
});

test("paths: a port links a mine to the country it ships to, but sharing a port does not connect two companies", () => {
  const g = buildIndex(
    [["company:1", "company"], ["company:2", "company"], ["project:1", "project"], ["project:2", "project"], ["port:p", "port"], ["country:IND", "country"], ["mineral:zinc", "mineral"]].map(([id, type]) => ({ id, type, label: id, detail: null })),
    ([["company:1", "owns", "project:1", null], ["company:2", "owns", "project:2", null], ["project:1", "ships_through", "port:p", "copper,gold"], ["project:2", "ships_through", "port:p", "zinc"], ["port:p", "ships_to", "country:IND", "copper"], ["port:p", "exports", "mineral:zinc", "zinc"]] as [string, string, string, string | null][])
      .map(([src, rel, dst, mineral], i) => ({ edge_id: i + 1, src, rel, dst, weight: null, mineral, detail: null, source: "test" })),
  );
  assert.equal(shortestPath(g, "company:1", "company:2"), null);
  assert.deepEqual(shortestPath(g, "project:1", "country:IND")!.map((e) => e.rel), ["ships_through", "ships_to"]);
  assert.equal(shortestPath(g, "project:2", "country:IND"), null, "the port ships India copper, not this mine's zinc");
  assert.equal(shortestPath(g, "mineral:zinc", "country:IND"), null);
  assert.equal(shortestPath(g, "mineral:zinc", "port:p")!.length, 1);
  assert.deepEqual(shortestPath(g, "project:1", "port:p")!.map((e) => e.rel), ["ships_through"]);
  assert.equal(edgeText(g, g.out.get("port:p")![0], "country:IND"), "country:IND receives minerals from port:p");
});

test("a subsidiary comes before sites with a share, so the cap never hides it", () => {
  const n = (id: string, type: string, label: string) => ({ id, type, label, detail: null, connector: true });
  const sites = Array.from({ length: 30 }, (_, i) => n(`site:${i}`, "site", `Mine ${i}`));
  const own = (edge_id: number, dst: string, weight: number | null, detail: string) => ({ edge_id, src: "company:1", rel: "owns", dst, weight, mineral: null, detail, source: "test" });
  const g = buildIndex([n("company:1", "company", "Parent"), n("company:2", "company", "Daughter"), ...sites], [...sites.map((s, i) => own(i + 1, s.id, 100, "operator")), own(99, "company:2", null, "parent company")]);
  assert.match(describe(g, "company:1", 12).join(" "), /Owns \(31\): Daughter \(subsidiary\); Mine/i);
  assert.match(describe(g, "company:2").join(" "), /Parent \(parent company\)/);
  assert.ok(ego(g, "company:1", { perRel: 5 }).edges.some((e) => e.dst === "company:2"));
});
