// Run: node --test tests/companybrand.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { companyBrand, withoutLegalForm, brandPattern, countryName, countryNames } from "../src/lib/companybrand.ts";

test("distinctive part of a company name", () => {
  for (const [n, b] of [["Nyrstar Australia", "Nyrstar"], ["Boliden AB", "Boliden"], ["Eramet SA", "Eramet"], ["Umicore SA", "Umicore"], ["Rio Tinto Group", "Rio Tinto"], ["Glencore Canada Corporation", "Glencore"], ["Anglo American plc", "Anglo American"], ["Agnico Eagle Mines Limited", "Agnico Eagle Mines"], ["Portovesme S.r.l.", "Portovesme"]]) assert.equal(companyBrand(n), b, n);
});
test("ordinary words and very short names are not used", () => {
  for (const n of ["Canada Nickel Company Inc.", "Metals Australia Ltd.", "Canada Carbon Inc.", "International Graphite Ltd", "International Lithium Corporation", "Freeport", "BHP", "Vale S.A."]) assert.equal(companyBrand(n), null, n);
});
test("pattern matches whole words at the start only", () => {
  const re = new RegExp(brandPattern("Nyrstar").replace("[[:alnum:]]", "[\\p{L}\\p{N}]"), "iu");
  for (const n of ["Nyrstar NV", "NYRSTAR N.V.", "Nyrstar Belgium N.V.", "Nyrstar"]) assert.ok(re.test(n), n);
  for (const n of ["Nyrstarland Ltd.", "Trafigura (Nyrstar)"]) assert.ok(!re.test(n), n);
  assert.equal(brandPattern("Freeport-McMoRan"), "^(the )?Freeport\\-McMoRan(?![[:alnum:]])");
});
test("country names", () => { assert.equal(countryName("USA"), "United States"); assert.equal(countryName("the DRC"), "Congo, Democratic Republic of the"); assert.equal(countryName(" Australia "), "Australia"); });
test("several countries", () => {
  assert.deepEqual(countryNames("Sweden and Finland"), ["Sweden and Finland", "Sweden", "Finland"]);
  assert.deepEqual(countryNames("Congo, Democratic Republic of the"), ["Congo, Democratic Republic of the"]);
  assert.deepEqual(countryNames("Australia"), ["Australia"]); assert.deepEqual(countryNames(" "), []);
});

test("the closing legal form does not matter when comparing names, every other word does", () => {
  for (const [a, b] of [["Vedanta Ltd", "Vedanta Limited"], ["Vedanta Ltd.", "Vedanta Limited"], ["Skorpion Zinc (Pty) Ltd.", "Skorpion Zinc Pty Ltd"], ["MMG Co., Ltd.", "MMG Limited"], ["Vedanta Resources plc", "Vedanta Resources Limited"]])
    assert.equal(withoutLegalForm(a).toLowerCase(), withoutLegalForm(b).toLowerCase());
  assert.notEqual(withoutLegalForm("Vedanta Resources Ltd"), withoutLegalForm("Vedanta Ltd"));
  assert.equal(withoutLegalForm("Norsk Hydro"), "Norsk Hydro");
  assert.equal(withoutLegalForm("Limited"), "Limited");
});
