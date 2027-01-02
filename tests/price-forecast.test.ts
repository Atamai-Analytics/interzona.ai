// Run: node --test tests/price-forecast.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastName, forecastBlock, type ForecastRow } from "../src/lib/price-forecast.ts";

test("commodity names find the right World Bank row", () => {
  for (const [q, n] of [["copper", "Copper"], ["Aluminium", "Aluminum"], ["iron ore", "Iron ore"], ["triple superphosphate", "TSP"], ["diammonium phosphate (DAP)", "DAP"], ["phosphate rock", "Phosphate rock"], ["potash", "Potassium chloride"], ["thermal coal", "Coal, Australia"], ["urea", "Urea, E. Europe"]]) assert.equal(forecastName(q), n, q);
});
test("minerals without a forecast return none", () => { for (const q of ["lithium", "cobalt", "rare earths", "graphite", "uranium", "palladium", "antimony", "titanium", ""]) assert.equal(forecastName(q), null, q); });

const row = (edition: string, forecast_year: number, value: number): ForecastRow => ({ source_commodity: "Copper", commodity_label: "Copper", unit: "$/mt", edition, forecast_year, value });
const rows = [row("2026-04-01", 2027, 11000), row("2026-10-01", 2028, 12500), row("2026-10-01", 2026, 13200), row("2026-04-01", 2026, 12000), row("2026-10-01", 2027, 13000)];
test("latest edition first, the earlier one named and dated", () => {
  const b = forecastBlock(rows)!;
  assert.equal(b.statements[0], "The World Bank's October 2026 forecast for Copper: US$13,200 in 2026, US$13,000 in 2027, US$12,500 in 2028 (yearly averages, per tonne).");
  assert.equal(b.statements[1], "Its April 2026 forecast was US$12,000 in 2026, US$11,000 in 2027.");
  assert.deepEqual(b.rows, [["2026", 13200, 12000], ["2027", 13000, 11000], ["2028", 12500, "not given"]]);
});
test("one edition only, and none", () => {
  const b = forecastBlock(rows.filter((r) => r.edition === "2026-10-01"))!;
  assert.equal(b.statements.length, 1); assert.equal(b.columns.length, 2); assert.equal(forecastBlock([]), null);
});
