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
