import type { MapData } from "@/lib/types";

// Group colours shared by the on-screen map and the PDF export: the three anomaly classes get fixed, meaningful colours; any other group
// takes the next palette colour.
const FIXED: Record<string, string> = {
  "New lead (no known occurrence nearby)": "#f59e0b",
  "Near an occurrence of a different commodity": "#a78bfa",
  "Near a known occurrence of this commodity": "#34d399",
};
const PALETTE = ["#60a5fa", "#f472b6", "#fbbf24", "#34d399", "#c084fc", "#fb7185", "#2dd4bf", "#a3e635"];

// Mine outlines (src/lib/outlines.ts): Xu et al. polygons filled by satellite activity trend; Tang & Werner polygons dashed, unfilled.
export const OUTLINE_STYLE: Record<string, { color: string; label: string }> = {
  active: { color: "#dc2626", label: "Mine outline, active trend" },
  stable: { color: "#b45309", label: "Mine outline, stable" },
  closed: { color: "#6b7280", label: "Mine outline, closed / re-greening" },
  tw: { color: "#7c3aed", label: "Mine outline (Tang & Werner)" },
};
export function outlineKey(o: { source: string; status?: string }) {
  return o.source === "tw" ? "tw" : o.status ?? "stable";
}
/** Legend entries for a map's outlines, in a fixed order, with counts. */
export function outlineLegend(map: MapData): { key: string; label: string; color: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const o of map.outlines ?? []) counts.set(outlineKey(o), (counts.get(outlineKey(o)) ?? 0) + 1);
  return ["active", "stable", "closed", "tw"].filter((k) => counts.has(k)).map((k) => ({ key: k, ...OUTLINE_STYLE[k], n: counts.get(k)! }));
}

export function mapGroups(map: MapData): { name: string; n: number; color: string }[] {
  const counts = new Map<string, number>();
  for (const p of map.points) counts.set(p.group, (counts.get(p.group) ?? 0) + 1);
  let i = 0;
  return [...counts.entries()].map(([name, n]) => ({ name, n, color: FIXED[name] ?? PALETTE[i++ % PALETTE.length] }));
}
