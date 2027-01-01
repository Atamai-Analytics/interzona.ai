import test from "node:test";
import assert from "node:assert/strict";
import { npvRanking } from "../src/lib/npv-ranking.ts";

test("largest first, one ranking per currency and tax basis", () => {
  const r = npvRanking([
    { project: "Dasa", npv_posttax: "fs_npv_posttax_8pct: 917 US$M", npv_pretax: "fs_npv_pretax_8pct: 1122 US$M" },
    { project: "Roca Honda", npv_posttax: "fs_npv_posttax_8pct: -7.3 US$M (study base case)" },
    { project: "PLS", npv_posttax: "fs_npv_posttax_8pct: 1325 US$M (study base case)" },
    { project: "Billions", npv_posttax: "fs_npv_posttax_8pct: 1.2 US$B" },
    { project: "Inkai", npv_posttax: "fs_npv_posttax: 4300 C$M at 12%" },
    { project: "Rook I", npv_posttax: "fs_npv_posttax_8pct: 6320 C$M" },
    { project: "Cigar Lake", npv_posttax: null, npv_pretax: "fs_npv_pretax_8pct: 2459.3 C$M" },
    { project: "Honeymoon", npv_posttax: null, npv_pretax: null },
  ]);
  assert.deepEqual(r["US$M, after tax"].map((x) => x.split(":")[0]), ["1. PLS", "2. Billions", "3. Dasa", "4. Roca Honda"]);
  assert.deepEqual(r["C$M, after tax"].map((x) => x.split(":")[0]), ["1. Rook I", "2. Inkai"]);
  assert.equal(r["C$M, before tax"].length, 1);
  assert.equal(Object.keys(r).length, 3);
});
