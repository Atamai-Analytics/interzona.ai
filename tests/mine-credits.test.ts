import test from "node:test";
import assert from "node:assert/strict";
import { mineProductionCredits as f } from "../src/lib/mine-credits.ts";
const res = (...rows: object[]) => JSON.stringify({ rows, rowCount: rows.length });
const Q = "SELECT s.name, p.year, p.value_tonnes FROM core.mine_production p JOIN core.mine_production_sites s USING (site_id) WHERE ";

test("no rows, no credit; other tables, no credit", () => {
  assert.deepEqual(f(Q + "s.name ILIKE '%langer%'", res()), []);
  assert.deepEqual(f("SELECT * FROM core.projects", res({ name: "x" })), []);
});
test("Kazatomprom rows alone credit Kazatomprom only", () => {
  assert.deepEqual(f(Q + "s.site_id LIKE 'KAP-%'", res({ name: "Karatau", year: 2025 })), ["kazatomprom"]);
  assert.deepEqual(f(Q + "s.name ILIKE '%SMCC%'", res({ name: "JV South Mining Chemical Company (SMCC)", value_tonnes: 2845 })), ["kazatomprom"]);
  assert.deepEqual(f(Q + "s.country_name = 'Kazakhstan' AND p.year = 2025", res({ name: "Karatau", year: 2025 }, { name: "Semizbay-U", year: "2025" })), ["kazatomprom"]);
  assert.deepEqual(f(Q + "s.country_name = 'Kazakhstan'", res({ name: "Karatau", t_2025: 3622 })), ["kazatomprom"]);
});
test("Jasansky's licence credit is kept whenever its rows are or may be there", () => {
  assert.deepEqual(f(Q + "s.name ILIKE '%escondida%'", res({ name: "Escondida", year: 2018 })), ["jasansky"]);
  assert.deepEqual(f(Q + "s.name ILIKE '%escondida%'", res({ name: "Escondida", year: 2024 })), ["jasansky"]);
  assert.deepEqual(f(Q + "s.site_id NOT LIKE 'KAP-%'", res({ name: "Escondida", year: 2018 })), ["jasansky"]);
  assert.deepEqual(f(Q + "s.country_name = 'Kazakhstan'", res({ name: "Karatau", year: 2025 }, { name: "Aktogay", year: 2018 })).sort(), ["jasansky", "kazatomprom"]);
  assert.deepEqual(f(Q + "s.country_name = 'Kazakhstan'", res({ total: 9 })).sort(), ["jasansky", "kazatomprom"]);
  assert.deepEqual(f(Q + "true", "cut off {"), ["jasansky"]);
});
