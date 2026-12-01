import { getPool } from "@/lib/db";
import type { MapData, MapOutline } from "@/lib/types";

// Adds the satellite-mapped mine outlines (core.mine_footprints: Xu et al. 2026 with an activity trend to 2022, and Tang & Werner 2023)
// that lie within about 1 km of a map's places, so a map of mines shows the pits, dumps and plant areas around each point (visible once
// the user zooms in on a wide map). Capped (largest outlines first) and simplified so an answer stays light. Any failure or slow query
// simply leaves the map without outlines.

const MAX_OUTLINES = 150;
const TIMEOUT_MS = 5000;

export const OUTLINES_NOTE =
  "Mine outlines: satellite-mapped mining areas within about 1 km of these places - filled = Xu et al. (2026), coloured by activity trend to 2022 " +
  "(not a reported operating status); dashed = Tang & Werner (2023). Both CC BY 4.0. An outline may belong to a neighbouring mine.";

export async function withOutlines(map: MapData): Promise<MapData> {
  if (!map.points.length || map.outlines) return map;
  const lats = map.points.map((p) => p.lat), lons = map.points.map((p) => p.lon);
  const span = Math.max(Math.max(...lats) - Math.min(...lats), Math.max(...lons) - Math.min(...lons));
  // Simplify more on larger maps (about 1/1500 of the span), between ~20 m and ~200 m, so outlines still look right when zoomed in.
  const tol = Math.min(0.002, Math.max(0.0002, span / 1500));
  const q = getPool().query(
    // 0.01 degrees is about 1 km (less east-west at high latitudes); the planar index keeps this to a few ms per place.
    `WITH p AS (SELECT DISTINCT ST_SetSRID(ST_MakePoint(x, y), 4326) AS g FROM unnest($1::float8[], $2::float8[]) AS t(x, y))
     SELECT DISTINCT ON (f.footprint_id) f.footprint_id, f.source_system, f.status, f.area_ha,
            ST_AsGeoJSON(ST_SimplifyPreserveTopology(f.geom, $3), 5) AS gj
     FROM p JOIN LATERAL (
       SELECT footprint_id, source_system, status, area_ha, geom FROM core.mine_footprints m
       WHERE ST_DWithin(m.geom, p.g, 0.01)
     ) f ON true
     ORDER BY f.footprint_id
     LIMIT ${MAX_OUTLINES * 2}`,
    [lons, lats, tol]
  );
  try {
    const r = await Promise.race([q, new Promise<null>((res) => setTimeout(() => res(null), TIMEOUT_MS))]);
    if (!r || !r.rows.length) return map;
    const outlines: MapOutline[] = [];
    const rows = [...r.rows].sort((a, b) => Number(b.area_ha) - Number(a.area_ha)).slice(0, MAX_OUTLINES);
    for (const row of rows) {
      const gj = JSON.parse(row.gj);
      const coords: number[][][][] = gj.type === "MultiPolygon" ? gj.coordinates : gj.type === "Polygon" ? [gj.coordinates] : [];
      if (!coords.length) continue;
      const status = row.status === "active" || row.status === "stable" || row.status === "closed" ? row.status : undefined;
      outlines.push({ source: row.source_system === "XU_SURFACE_MINING_2025" ? "xu" : "tw", status, areaHa: Math.round(Number(row.area_ha)), coords });
    }
    if (!outlines.length) return map;
    return { ...map, outlines, outlinesNote: OUTLINES_NOTE };
  } catch (err) {
    console.warn("[outlines] skipped:", String(err).slice(0, 120));
    return map;
  }
}
