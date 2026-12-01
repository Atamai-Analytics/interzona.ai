import type { MapData } from "@/lib/types";
import { OUTLINE_STYLE, outlineKey } from "@/lib/mapColors";

type Leaflet = typeof import("leaflet");

/** The extent of a map's mine outlines, from their coordinates (no layers needed), so the view can be set before they are drawn. */
export function outlineBounds(L: Leaflet, map: MapData) {
  const b = L.latLngBounds([]);
  for (const o of map.outlines ?? []) for (const poly of o.coords) for (const ring of poly) for (const [lon, lat] of ring) b.extend([lat, lon]);
  return b;
}

// Draws a map's mine outlines: Xu et al. polygons filled in their activity colour, Tang & Werner dashed and unfilled. Call it AFTER the
// map has a view (fitBounds / setView): Leaflet throws if polygons are added to a map without one. Outlines go to the back, under the
// place markers.
export function drawOutlines(L: Leaflet, instance: import("leaflet").Map, map: MapData, interactive: boolean) {
  // Largest first, so small outlines sit on top and stay clickable.
  const outlines = [...(map.outlines ?? [])].sort((a, b) => b.areaHa - a.areaHa);
  for (const o of outlines) {
    const st = OUTLINE_STYLE[outlineKey(o)];
    const layer = L.geoJSON({ type: "MultiPolygon", coordinates: o.coords } as GeoJSON.MultiPolygon, {
      interactive,
      style: o.source === "tw"
        ? { color: st.color, weight: 1.5, dashArray: "4 3", fill: false, opacity: 0.9 }
        : { color: st.color, weight: 1.2, fillColor: st.color, fillOpacity: 0.22, opacity: 0.9 },
    }).addTo(instance);
    layer.bringToBack();
    if (interactive) {
      const area = o.areaHa.toLocaleString("en-US");
      layer.bindPopup(
        o.source === "tw"
          ? `Mine outline, ${area} ha<br><span style="font-size:11px">Tang &amp; Werner (2023), satellite-mapped</span>`
          : `Mine outline, ${area} ha<br><span style="font-size:11px">Satellite activity trend to 2022: <b>${o.status ?? "n/a"}</b> (not a reported operating status). Xu et al. (2026)</span>`
      );
    }
  }
}
