import test from "node:test";
import assert from "node:assert/strict";
import { countSentence as f } from "../src/lib/asset-counts.ts";
test("Rio Tinto: two kinds, some not placed, one extra marker explained", () => {
  assert.equal(f({ company: 53, companyPlaced: 37, usgs: 48, usgsPlaced: 48, markers: 86 }),
    "101 assets: 53 company asset records (37 with a position) and 48 USGS-listed sites (48 with a position). 85 of the 101 have a position; 16 could not be placed. The map also marks 1 site under a similar company name, in a separate group, so it shows 86 markers; that site is not among the 101.");
});
test("all placed, no extra markers", () => {
  assert.equal(f({ company: 3, companyPlaced: 3, usgs: 2, usgsPlaced: 2, markers: 5 }),
    "5 assets: 3 company asset records (3 with a position) and 2 USGS-listed sites (2 with a position). 5 of the 5 have a position.");
});
test("one kind only", () => {
  assert.equal(f({ company: 2, companyPlaced: 1, usgs: 0, usgsPlaced: 0, markers: 1 }), "2 company asset records. 1 of the 2 has a position; 1 could not be placed.");
  assert.equal(f({ company: 0, companyPlaced: 0, usgs: 1, usgsPlaced: 0, markers: 3 }),
    "1 USGS-listed site. 0 of the 1 have a position; 1 could not be placed. The map also marks 3 sites under a similar company name, in a separate group, so it shows 3 markers; those sites are not among the 1.");
});
