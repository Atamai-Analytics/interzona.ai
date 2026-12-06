// Tests for the policy/source comparison (src/lib/compare.ts). Run: node --test tests/compare.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareSources, sourceStatements, listMatrix, listStatements, SOURCE_PAIRS } from "../src/lib/compare.ts";

const f = JSON.parse(readFileSync(new URL("./fixtures/sources.json", import.meta.url), "utf8"));
const cs = compareSources(f.usgs, f.iea);

test("every pair is compared and shares sum to about 100 per source", () => {
  assert.equal(cs.length, SOURCE_PAIRS.length);
  for (const c of cs) {
    const u = c.rows.reduce((a, r) => a + (r.usgsPct ?? 0), 0);
    assert.ok(u > 75 && u < 101, `${c.key} usgs ${u}`);
    const i = c.rows.reduce((a, r) => a + (r.ieaPct ?? 0), 0);
    assert.ok(i > 60 && i <= 100.5, `${c.key} iea ${i}`);
  }
});

test("known picture: DRC leads cobalt and Australia lithium in both; USGS withholds US lithium", () => {
  const co = cs.find((c) => c.key === "cobalt-mining")!;
  assert.ok(co.sameLeader && co.usgsLeader === "DR Congo");
  const li = cs.find((c) => c.key === "lithium-mining")!;
  assert.ok(li.sameLeader && li.usgsLeader === "Australia");
  assert.deepEqual(li.withheld, ["United States"]);
  assert.ok(Math.abs(li.worldDiffPct) < 20);
});

test("statements quote both sources", () => {
  const s = sourceStatements(cs).join(" ");
  assert.match(s, /USGS/); assert.match(s, /IEA/); assert.match(s, /Rare-earth mining/);
});

test("list matrix: rare earths counted once per list; on-every-list and only-one statements", () => {
  const rows = [
    { jurisdiction: "A", list: "Critical", year: 2024, document_id: 1, page: null, mineral_key: "rare_earths", element: "Dy", as_published: "dysprosium" },
    { jurisdiction: "A", list: "Critical", year: 2024, document_id: 1, page: null, mineral_key: "rare_earths", element: "Tb", as_published: "terbium" },
    { jurisdiction: "A", list: "Critical", year: 2024, document_id: 1, page: null, mineral_key: "lithium", element: null, as_published: "lithium" },
    { jurisdiction: "B", list: "Critical", year: 2025, document_id: 2, page: null, mineral_key: "rare_earths", element: null, as_published: "REE" },
    { jurisdiction: "B", list: "Critical", year: 2025, document_id: 2, page: null, mineral_key: "copper", element: null, as_published: "copper" },
  ];
  const m = listMatrix(rows);
  assert.equal(m.minerals[0].key, "rare_earths");
  assert.equal(m.minerals[0].on.length, 2);
  assert.deepEqual(m.minerals[0].published["A | Critical"], ["dysprosium", "terbium"]);
  const s = listStatements(m).join(" ");
  assert.match(s, /On every jurisdiction's lists \(1\): Rare earths/);
  assert.match(s, /Only A lists: Lithium/);
  assert.match(s, /Only B lists: Copper/);
});
