// Companies' own forecasts ("guidance") set against what they later reported. The comparison is worked out here, not by the AI.
export type GuidanceRow = { company: string; pe: string; asset: string | null; commodity: string | null; measure: string; low: number; high: number; unit: string; basis: string | null; latest: boolean; doc_title: string | null; page: number | null };
export type ActualRow = { company: string; pe: string; asset_name: string | null; commodity: string | null; metric: string; value: number; unit: string };
export type Forecast = {
  company: string; year: string; asset: string | null; commodity: string | null; measure: string; low: number; high: number; unit: string; basis: string | null;
  newest_in_our_reports: boolean; actual: number | null; result: string; source: string;
};

// Units that differ only by size. Wet tonnes, tonnes and ounces are never mixed.
const SIZE: Record<string, [string, number]> = {
  tonnes: ["t", 1], kt: ["t", 1e3], Mt: ["t", 1e6], wmt: ["wmt", 1], "million wmt": ["wmt", 1e6], oz: ["oz", 1], koz: ["oz", 1e3], "million oz": ["oz", 1e6],
};
/** A value moved from one unit to another, or null when the two units do not measure the same thing. */
export function toUnit(value: number, from: string, to: string): number | null {
  if (from === to) return value;
  const a = SIZE[from], b = SIZE[to];
  return a && b && a[0] === b[0] ? Number(((value * a[1]) / b[1]).toPrecision(12)) : null;
}

export function outcome(low: number, high: number, actual: number | null, measure: string): string {
  if (actual === null) return "no reported result held to compare with";
  const cost = measure.startsWith("unit_cost"), target = low === high ? "the target" : "the forecast range";
  if (actual < low) return cost ? `below ${target} (cheaper than forecast)` : `below ${target} (missed)`;
  if (actual > high) return cost ? `above ${target} (more expensive than forecast)` : `above ${target}`;
  return low === high ? "on target" : "within the forecast range";
}

const key = (company: string, pe: string, asset: string | null, commodity: string | null, measure: string) => [company, pe.slice(0, 10), asset ?? "", (commodity ?? "").toLowerCase(), measure].join("|");

export function compareForecasts(guidance: GuidanceRow[], actuals: ActualRow[]): Forecast[] {
  const seen = new Map<string, ActualRow[]>();
  for (const a of actuals) {
    const k = key(a.company, a.pe, a.asset_name, a.commodity, a.metric);
    seen.set(k, [...(seen.get(k) ?? []), a]);
  }
  return guidance
    .map((g) => {
      const found = seen.get(key(g.company, g.pe, g.asset, g.commodity, g.measure)) ?? [];
      const values = [...new Set(found.map((a) => toUnit(a.value, a.unit, g.unit)).filter((v): v is number => v !== null))];
      const actual = values.length === 1 ? values[0] : null;
      return {
        company: g.company, year: g.pe.slice(0, 7), asset: g.asset, commodity: g.commodity, measure: g.measure, low: g.low, high: g.high, unit: g.unit, basis: g.basis, newest_in_our_reports: g.latest, actual,
        result: values.length > 1 ? "reported on more than one basis, so not compared automatically; see the figures" : outcome(g.low, g.high, actual, g.measure),
        source: g.doc_title ? `${g.doc_title}, page ${g.page ?? "n/a"}` : "source not recorded",
      };
    })
    .sort((a, b) => a.company.localeCompare(b.company) || (a.asset ?? "").localeCompare(b.asset ?? "") || (a.commodity ?? "").localeCompare(b.commodity ?? "") || a.measure.localeCompare(b.measure) || a.year.localeCompare(b.year) || Number(a.newest_in_our_reports) - Number(b.newest_in_our_reports));
}

export const FORECAST_NOTE =
  "Forecasts are the company's own guidance as printed in the reports we hold; they are NOT actual output. newest_in_our_reports=false means the company later replaced that range, so give both and say which is newer. " +
  "Companies often change guidance during the year: for the current or a future year, say which report the forecast comes from and that a newer one may exist, and check the web when it is available. The result field is already worked out: use it, do not recompute it.";
