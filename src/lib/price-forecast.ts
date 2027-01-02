// The World Bank's published price forecasts (markets.price_forecasts, Commodity Markets Outlook). They are the World Bank's view: always named, dated by edition and kept apart
// from recorded prices and from our own tested ranges (outlook.ts). No server imports here, so the wording can be tested.

export type ForecastRow = { source_commodity: string; commodity_label: string; unit: string; edition: string; forecast_year: number; value: number };

export const FORECAST_CREDIT = "World Bank, Commodity Markets Outlook (CC BY 3.0 IGO)";
export const NO_FORECAST = "The World Bank forecasts we hold do not cover lithium, cobalt, rare earths, graphite, uranium, palladium or other minor metals.";

// Order matters: 'triple superphosphate' and 'diammonium phosphate' must not be read as phosphate rock.
const NAMES: [RegExp, string][] = [
  [/\burea\b/i, "Urea, E. Europe"], [/\bdap\b|diammonium/i, "DAP"], [/\btsp\b|superphosph/i, "TSP"], [/phosph/i, "Phosphate rock"], [/potash|potass|\bmop\b/i, "Potassium chloride"],
  [/\bcoal\b/i, "Coal, Australia"], [/alumin/i, "Aluminum"], [/copper/i, "Copper"], [/\biron\b/i, "Iron ore"], [/\blead\b/i, "Lead"], [/nickel/i, "Nickel"], [/\btin\b/i, "Tin"], [/zinc/i, "Zinc"],
  [/\bgold\b/i, "Gold"], [/silver/i, "Silver"], [/platinum/i, "Platinum"],
];
/** Name used in the World Bank table, or null when it publishes no forecast we hold. */
export const forecastName = (q: string): string | null => NAMES.find(([re]) => re.test(q))?.[1] ?? null;

const UNIT: Record<string, string> = { "$/mt": "per tonne", "$/dmt": "per dry tonne", "$/toz": "per troy ounce" };
const money = (v: number) => "US$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
export const editionName = (d: string) => new Date(d.slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const list = (rows: ForecastRow[]) => rows.map((r) => `${money(r.value)} in ${r.forecast_year}`).join(", ");

/** Latest edition, the one before it, and sentences that can be quoted as they stand. */
export function forecastBlock(all: ForecastRow[]) {
  const editions = [...new Set(all.map((r) => r.edition))].sort().reverse();
  if (!editions.length) return null;
  const of = (e?: string) => all.filter((r) => r.edition === e).sort((a, b) => a.forecast_year - b.forecast_year);
  const now = of(editions[0]), before = of(editions[1]);
  const { commodity_label: label, unit } = now[0];
  const per = UNIT[unit] ?? unit, latest = editionName(editions[0]), earlier = editions[1] ? editionName(editions[1]) : undefined;
  const statements = [`The World Bank's ${latest} forecast for ${label}: ${list(now)} (yearly averages, ${per}).`];
  if (before.length) statements.push(`Its ${earlier} forecast was ${list(before)}.`);
  const years = now.map((r) => r.forecast_year);
  const at = (rows: ForecastRow[], y: number) => rows.find((r) => r.forecast_year === y);
  return {
    label, unit, latest, statements,
    columns: ["Year (average)", `${latest} forecast`, ...(before.length ? [`${earlier} forecast`] : [])],
    rows: years.map((y) => [String(y), at(now, y)!.value, ...(before.length ? [at(before, y)?.value ?? "not given"] : [])]),
  };
}
