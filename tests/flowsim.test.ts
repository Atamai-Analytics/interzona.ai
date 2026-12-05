// Tests for the flow simulator (src/lib/flowsim.ts) on the 2025 rare-earth network fixture.
// Run: node --test tests/flowsim.test.ts   (Node 24 strips the types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, DEFAULT_PARAMS, type FlowNetwork } from "../src/lib/flowsim.ts";

const net = JSON.parse(readFileSync(new URL("./fixtures/flow_ree_2025.json", import.meta.url), "utf8")) as FlowNetwork;

test("network is balanced: each stage carries the same total", () => {
  const tot = (s: string) => net.nodes.filter((n) => n.stage === s).reduce((a, n) => a + n.kt, 0);
  assert.ok(Math.abs(tot("mine") + tot("feed") - tot("refine")) < 0.05);
  assert.ok(Math.abs(tot("refine") - tot("magnet")) < 0.05);
  assert.ok(Math.abs(tot("magnet") - tot("use")) < 0.05);
  for (const n of net.nodes.filter((x) => x.stage !== "mine" && x.stage !== "feed")) {
    const inflow = net.edges.filter((e) => e.to_stage === n.stage && e.to_node === n.node).reduce((a, e) => a + e.kt, 0);
    assert.ok(Math.abs(inflow - n.kt) < 0.02, `${n.stage}:${n.node} in ${inflow} vs ${n.kt}`);
  }
});

test("no disruption: no shortfall anywhere", () => {
  const r = simulate(net, []);
  assert.equal(r.totalShortfallKt, 0);
  for (const s of r.stages) assert.ok(s.pct > 99.5, `${s.stage} ${s.pct}`);
  assert.ok(r.series.every((d) => d.world > 99.5));
});

test("China halts magnet exports: importers run short after their stocks, China does not", () => {
  const r = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100 }]);
  const eu = r.regions.find((x) => x.node === "EU")!;
  const cn = r.regions.find((x) => x.node === "CHN")!;
  assert.equal(cn.shortfallKt, 0);
  assert.ok(eu.shortfallKt > 0);
  // EU holds 60 days of stock plus 30 days of shipments on the water: nothing short before about day 60
  assert.ok(eu.firstShortDay !== null && eu.firstShortDay >= 55, `first short day ${eu.firstShortDay}`);
  assert.ok(r.withheldKt > 0);
});

test("a partial cut hurts less than a full one", () => {
  const full = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100 }]);
  const half = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 50 }]);
  assert.ok(half.totalShortfallKt < full.totalShortfallKt);
  assert.ok(half.totalShortfallKt > 0);
});

test("exempt buyers are not cut", () => {
  const r = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100, exempt: ["EU"] }]);
  assert.equal(r.regions.find((x) => x.node === "EU")!.shortfallKt, 0);
});

test("Myanmar mine halt for two years runs through stocks to a shortage; spare capacity softens it", () => {
  const noSpare = simulate(net, [{ country: "MMR", stage: "mine", kind: "output_cut", pct: 100 }], { ...DEFAULT_PARAMS, stockDays: { refine: 15, magnet: 20, use: 30 }, sparePct: 0, days: 730 });
  const spare = simulate(net, [{ country: "MMR", stage: "mine", kind: "output_cut", pct: 100 }], { ...DEFAULT_PARAMS, stockDays: { refine: 15, magnet: 20, use: 30 }, sparePct: 20, days: 730 });
  assert.ok(noSpare.stages.find((s) => s.stage === "refine")!.pct < 99);
  assert.ok(noSpare.totalShortfallKt > 0);
  assert.ok(spare.totalShortfallKt < noSpare.totalShortfallKt);
  assert.ok(spare.spareUsedKt > 0);
});

test("more stock delays the first shortage", () => {
  const d = [{ country: "CHN", stage: "magnet", kind: "export_cut" as const, pct: 100 }];
  const a = simulate(net, d, { ...DEFAULT_PARAMS, stockDays: { ...DEFAULT_PARAMS.stockDays, use: 30 } });
  const b = simulate(net, d, { ...DEFAULT_PARAMS, stockDays: { ...DEFAULT_PARAMS.stockDays, use: 120 } });
  const fa = a.regions.find((x) => x.node === "USA")!.firstShortDay ?? 999;
  const fb = b.regions.find((x) => x.node === "USA")!.firstShortDay ?? 999;
  assert.ok(fb > fa, `${fa} vs ${fb}`);
});

test("a disruption that ends lets supply recover", () => {
  const r = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100, startDay: 0, durationDays: 90 }], { ...DEFAULT_PARAMS, days: 365 });
  const last = r.series[r.series.length - 1];
  assert.ok(last.world > 99, `world at end ${last.world}`);
});

test("mass is conserved: delivered plus shortfall equals demand", () => {
  const r = simulate(net, [{ country: "CHN", stage: "refine", kind: "export_cut", pct: 100 }]);
  for (const g of r.regions) assert.ok(Math.abs(g.demandKt - g.shortfallKt - (g.demandKt * (100 - g.shortfallPct)) / 100) < 0.2);
  const use = r.stages.find((s) => s.stage === "use")!;
  assert.ok(Math.abs(use.normalKt - use.deliveredKt - r.totalShortfallKt) < 0.5, `${use.normalKt} ${use.deliveredKt} ${r.totalShortfallKt}`);
});

// ---- brief (src/lib/flowbrief.ts) ----
import { buildBrief, encodeScenario, decodeScenario } from "../src/lib/flowbrief.ts";

test("scenario link round-trips", () => {
  const s = { year: 2030, ds: [{ country: "CHN", stage: "magnet", kind: "export_cut" as const, pct: 80, startDay: 10, durationDays: 90, exempt: ["EU", "JPN"] }], p: { ...DEFAULT_PARAMS, sparePct: 15 } };
  const back = decodeScenario(encodeScenario(s))!;
  assert.equal(back.year, 2030);
  assert.deepEqual(back.ds[0], { country: "CHN", stage: "magnet", kind: "export_cut", pct: 80, startDay: 10, durationDays: 90, exempt: ["EU", "JPN"] });
  assert.equal(back.p.sparePct, 15);
  assert.equal(decodeScenario("not-a-scenario"), null);
});

test("brief: China magnet ban has a judgement, sensitivity rows and stock as a driver", () => {
  const b = buildBrief(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100 }], DEFAULT_PARAMS);
  assert.match(b.title, /China halts magnet exports/);
  assert.match(b.keyJudgement[0], /^If China halts magnet exports, .* unmet over 180 days/);
  assert.ok(b.sensitivity.length >= 6);
  const twice = b.sensitivity.find((x) => /twice the stock/.test(x.case))!;
  assert.ok(twice.shortfallKt < b.sensitivity[0].shortfallKt);
  assert.ok(b.drivers.some((d) => /twice the stock/.test(d)));
});

test("brief: an absorbed scenario says so and names the case that breaks it", () => {
  const b = buildBrief(net, [{ country: "MMR", stage: "mine", kind: "output_cut", pct: 100 }], DEFAULT_PARAMS);
  assert.match(b.keyJudgement[0], /absorbed/);
  assert.match(b.unknowns[0], /dysprosium/i);
});
