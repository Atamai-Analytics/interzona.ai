// Tests for the Monte Carlo layer (src/lib/flowmc.ts) on the 2025 rare-earth network fixture.
// Run: node --test tests/flowmc.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { simulate, DEFAULT_PARAMS, type FlowNetwork } from "../src/lib/flowsim.ts";
import { runMonteCarlo, normalizeConfig, drawAll, quantile, spearman, rng, MC_PRESETS, type McEvent } from "../src/lib/flowmc.ts";

const net = JSON.parse(readFileSync(new URL("./fixtures/flow_ree_2025.json", import.meta.url), "utf8")) as FlowNetwork;
const ban: McEvent = { id: "ban", country: "CHN", stage: "magnet", kind: "export_cut", probability: 1, pct: [100, 100], duration: [120, 120], start: [0, 0] };
const fixed = { stockFactor: [1, 1], sparePct: [10, 10], rampDays: [90, 90], lagDays: [30, 30] } as const;

test("statistics helpers", () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(quantile([0, 10], 0.95), 9.5);
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  assert.equal(spearman([1, 1, 1, 1], [1, 2, 3, 4]), 0);
  const a = rng(7), b = rng(7);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test("same seed, same answer; different seed, different draws", () => {
  const cfg = { runs: 60, seed: 42, days: 180, events: MC_PRESETS[0].events };
  const x = runMonteCarlo(net, cfg), y = runMonteCarlo(net, cfg);
  assert.deepEqual(x.summary, y.summary);
  const z = drawAll(normalizeConfig({ ...cfg, seed: 43 }));
  assert.notDeepEqual(z.map((d) => d.stockFactor), x.draws.map((d) => d.stockFactor));
});

test("events that never happen give the baseline (no shortfall)", () => {
  const m = runMonteCarlo(net, { runs: 50, seed: 1, days: 180, events: [{ ...ban, probability: 0 }] });
  assert.equal(m.summary.pAny, 0);
  assert.equal(m.summary.shortfallPct.max, 0);
});

test("a certain event with fixed assumptions equals the one-off simulator", () => {
  const m = runMonteCarlo(net, { runs: 50, seed: 3, days: 180, events: [ban], unc: { ...fixed } as never });
  const one = simulate(net, [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100, startDay: 0, durationDays: 120 }], DEFAULT_PARAMS);
  const pct = (100 * one.totalShortfallKt) / one.totalDemandKt;
  assert.ok(Math.abs(m.summary.shortfallPct.p50 - pct) < 0.02, `${m.summary.shortfallPct.p50} vs ${pct}`);
  assert.equal(m.summary.shortfallPct.p50, m.summary.shortfallPct.p95); // nothing varies
  assert.equal(m.summary.pAny, 100);
});

test("probability is honoured and more stock means less shortfall", () => {
  const m = runMonteCarlo(net, { runs: 400, seed: 11, days: 180, events: [{ ...ban, probability: 0.3 }] });
  const share = m.summary.events[0].occurredShare;
  assert.ok(share > 22 && share < 38, `occurred in ${share}% of runs`);
  assert.ok(m.summary.events[0].meanIfOn > m.summary.events[0].meanIfOff);
  assert.equal(m.summary.sensitivity[0].input, "ban"); // the event itself drives the result most
  const stock = m.summary.sensitivity.find((s) => s.input === "stock")!;
  assert.ok(stock.rho <= 0, `stock rho ${stock.rho}`);
  const certain = runMonteCarlo(net, { runs: 200, seed: 5, days: 180, events: [{ ...ban, duration: [90, 180] }] });
  const st = certain.summary.sensitivity.find((s) => s.input === "stock")!;
  assert.ok(st.rho < -0.3, `with a certain ban, stocks should matter: rho ${st.rho}`);
});

test("summary is complete and worded as conditional", () => {
  const m = runMonteCarlo(net, { runs: 80, seed: 9, days: 180, events: MC_PRESETS[1].events });
  assert.equal(m.summary.histogram.reduce((a, b) => a + b.count, 0) + m.summary.zeroRuns, 80);
  assert.ok(m.summary.regions.length >= 5);
  assert.ok(m.summary.statements.some((s) => /not a forecast/.test(s)));
  assert.ok(m.summary.statements.some((s) => /assumptions, not measured odds/.test(s)));
  const n = normalizeConfig({ runs: 99999, days: 5, events: [{ ...ban, pct: [120, -5] as never, probability: 3 }] });
  assert.equal(n.runs, 2000); assert.equal(n.days, 30); assert.deepEqual(n.events[0].pct, [1, 100]); assert.equal(n.events[0].probability, 1);
});

test("share link round-trips the set-up", async () => {
  const { encodeMc, decodeMc, MC_PRESETS, DEFAULT_UNC } = await import("../src/lib/flowmc.ts");
  const x = { year: 2030, runs: 1000, seed: 42, days: 365, events: MC_PRESETS[0].events.map((e) => ({ ...e, exempt: ["EU"] })), unc: { ...DEFAULT_UNC, sparePct: [0, 10] as [number, number] } };
  const y = decodeMc(encodeMc(x))!;
  assert.equal(y.year, 2030); assert.equal(y.runs, 1000); assert.equal(y.seed, 42); assert.equal(y.days, 365);
  assert.deepEqual(y.unc.sparePct, [0, 10]);
  assert.equal(y.events.length, 2); assert.equal(y.events[0].country, "CHN"); assert.equal(y.events[0].probability, 0.25); assert.deepEqual(y.events[0].exempt, ["EU"]);
  assert.equal(decodeMc("not-base64!!"), null);
});
