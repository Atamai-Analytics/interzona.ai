// Shared by the World coverage page and the small map on the front page: colours for counts, and country outlines as SVG paths.

/** Dark (few) to bright (many) on the dark base map; class i covers [10^i, 10^(i+1)). */
export const RAMP = ["#3b2a6e", "#3e4a8c", "#35648f", "#2a7e8e", "#20978a", "#35b07a", "#7cc75a", "#c8dc3c", "#fde725"];
export const NONE = "#1f2937";

/** Colour class of a count: -1 for none, else its power of ten (capped at the last colour). */
export const tenClass = (v: number) => (v >= 1 ? Math.min(String(Math.floor(v)).length - 1, RAMP.length - 1) : -1);
export const classLabel = (i: number, last: boolean) => (last ? `${(10 ** i).toLocaleString("en-US")} or more` : `${(10 ** i).toLocaleString("en-US")}–${(10 ** (i + 1) - 1).toLocaleString("en-US")}`);

export const MAP_W = 1080;
export const MAP_H = 480;
const point = ([lon, lat]: number[]) => `${Math.round((lon + 180) * 3)} ${Math.round((84 - lat) * 3.4)}`;

/** Country outlines on a plain longitude/latitude grid, whole pixels only (Antarctica left out). */
export function outlines(geo: GeoJSON.FeatureCollection): { a3: string; name: string; d: string }[] {
  const out: { a3: string; name: string; d: string }[] = [];
  for (const f of geo.features) {
    const { a3, name } = (f.properties ?? {}) as { a3: string; name: string };
    const g = f.geometry;
    if (a3 === "ATA" || (g?.type !== "Polygon" && g?.type !== "MultiPolygon")) continue;
    let d = "";
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
      const pts = poly[0].map(point).filter((p, i, all) => p !== all[i - 1]);
      if (pts.length > 3) d += `M${pts.join("L")}Z`;
    }
    if (d) out.push({ a3, name, d });
  }
  return out;
}

/** "Australia, the USA and Canada": the countries with the most of something, largest first. */
export function topCountries<T extends { name: string; a3: string }>(rows: T[], value: (r: T) => number, n: number): string {
  const names = rows.filter((r) => r.a3 !== "OFF" && value(r) > 0).sort((a, b) => value(b) - value(a)).slice(0, n)
    .map((r) => (r.a3 === "USA" ? "the USA" : r.a3 === "GBR" ? "the UK" : r.name));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : (names[0] ?? "");
}
