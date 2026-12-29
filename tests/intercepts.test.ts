// Drill-intercept maths: the ordinary rule (gaps = zero grade) and the Western Australian one (short gaps = unknown).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSegments, compositeHole, knownM, thinlySampled } from "../src/lib/composite.ts";

const o = { cutPpm: 100, minWidth: 1, maxDil: 3 };
const iv = (rows: [number, number, number][]) => rows.map(([from, to, g]) => ({ from, to, g }));

test("gaps count as zero by default", () => {
  const { segs } = buildSegments(iv([[0, 1, 300], [3, 4, 300]]), 1e6);
  const [c] = compositeHole(segs, o);
  assert.deepEqual([c.from, c.to, c.len, c.grade, c.unknownM, c.unassayedM], [0, 4, 4, 150, 0, 2]);
});

test("short gaps can count as unknown", () => {
  const { segs } = buildSegments(iv([[0, 1, 300], [3, 4, 300]]), 1e6, 5);
  const [c] = compositeHole(segs, o);
  assert.deepEqual([c.from, c.to, c.len, c.grade, c.unknownM, c.unassayedM, knownM(c), thinlySampled(c)], [0, 4, 4, 300, 2, 0, 2, true]);
});

test("long gaps still split, and low-grade core still dilutes", () => {
  assert.equal(compositeHole(buildSegments(iv([[0, 1, 300], [7, 8, 300]]), 1e6, 5).segs, o).length, 2);
  const [c] = compositeHole(buildSegments(iv([[0, 1, 300], [1, 2, 0], [3, 4, 300]]), 1e6, 5).segs, o);
  assert.deepEqual([c.len, c.grade, c.dilutionM, c.unknownM], [4, 200, 1, 1]);
});

test("the minimum width counts sampled metres only", () => {
  assert.equal(compositeHole(buildSegments(iv([[0, 1, 300], [4, 5, 300]]), 1e6, 5).segs, { ...o, minWidth: 3 }).length, 0);
});
