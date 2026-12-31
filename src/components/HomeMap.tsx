"use client";

import { WorkingPanel } from "@/components/Working";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MAP_H, MAP_W, NONE, RAMP, classLabel, outlines, tenClass } from "@/lib/coverage-map";

// The front page's small world map: how many mineral sites, samples, drill holes or documents the database holds per country.
// Same figures, boundaries and colours as the World coverage page, drawn as plain SVG so the front page does not load a map library.

export type CountryRow = { a3: string; name: string; occurrences: number; samples: number; drill_holes: number; documents: number };
type Key = "occurrences" | "samples" | "drill_holes" | "documents";
const KEYS: { key: Key; label: string }[] = [
  { key: "occurrences", label: "mineral sites" },
  { key: "samples", label: "samples" },
  { key: "drill_holes", label: "drill holes" },
  { key: "documents", label: "documents" },
];
const full = (v: number) => v.toLocaleString("en-US");
const figure = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)} million` : full(v));

export function HomeMap({ rows, documents, failed }: { rows: CountryRow[] | null; documents: number | null; failed: boolean }) {
  const [geo, setGeo] = useState<GeoJSON.FeatureCollection | null>(null);
  const [geoFailed, setGeoFailed] = useState(false);
  const [key, setKey] = useState<Key>("occurrences");
  const [tip, setTip] = useState<{ a3: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    fetch("/coverage-countries.geojson")
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((g) => live && setGeo(g))
      .catch(() => live && setGeoFailed(true));
    return () => { live = false; };
  }, []);

  const shapes = useMemo(() => (geo ? outlines(geo) : []), [geo]);
  const byA3 = useMemo(() => new Map((rows ?? []).map((r) => [r.a3, r])), [rows]);
  // A document can be tagged to several countries or to none, so its total is the library's, not the sum over countries.
  const total = (k: Key) => (k === "documents" ? documents : rows ? rows.reduce((s, r) => s + r[k], 0) : null);
  const top = Math.max(-1, ...shapes.map((s) => tenClass(byA3.get(s.a3)?.[key] ?? 0)));
  const label = KEYS.find((k) => k.key === key)!.label;
  const tipShape = tip && shapes.find((s) => s.a3 === tip.a3);

  function move(e: React.PointerEvent) {
    const a3 = (e.target as Element).getAttribute("data-a3");
    const r = box.current?.getBoundingClientRect();
    setTip(a3 && r ? { a3, x: Math.max(0, Math.min(e.clientX - r.left + 12, r.width - 220)), y: e.clientY - r.top + 14 } : null);
  }

  return (
    <section aria-labelledby="holds">
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        <h2 id="holds" className="text-lg font-semibold text-gray-100">What the database holds</h2>
        <Link href="/tools/coverage" className="text-sm text-teal-100 underline hover:text-white">Open the full map</Link>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 sm:flex sm:gap-x-6">
        {KEYS.map((k) => {
          const t = total(k.key);
          return (
            <button key={k.key} type="button" aria-pressed={key === k.key} onClick={() => { setKey(k.key); setTip(null); }}
              className={`border-b-2 py-2 pr-3 text-left ${key === k.key ? "border-teal-400" : "border-transparent hover:border-gray-600"}`}>
              <span className="block text-xl font-semibold text-gray-100">{t === null ? "…" : figure(t)}</span>
              <span className="text-xs text-gray-400">{k.label}</span>
            </button>
          );
        })}
      </div>
      {failed || geoFailed ? (
        <p className="mt-4 text-sm text-gray-400">The map could not be loaded just now. The tools and questions still work.</p>
      ) : (
        <>
          <div ref={box} className="relative mt-4" onPointerMove={move} onPointerDown={move} onPointerLeave={() => setTip(null)}>
            <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="block w-full" role="img" aria-label={`World map shaded by the number of ${label} in each country. The full map has the same figures as a table.`}>
              {rows && shapes.map((s) => {
                const c = tenClass(byA3.get(s.a3)?.[key] ?? 0);
                return <path key={s.a3} d={s.d} data-a3={s.a3} fill={c < 0 ? NONE : RAMP[c]} stroke={tip?.a3 === s.a3 ? "#f9fafb" : "#030712"} strokeWidth={tip?.a3 === s.a3 ? 1.6 : 0.6} />;
              })}
            </svg>
            {(!rows || !geo) && <WorkingPanel label="Loading the map" className="absolute inset-0" />}
            {tip && tipShape && (
              <p className="pointer-events-none absolute z-10 max-w-[220px] rounded-md border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-xs text-gray-100" style={{ left: tip.x, top: tip.y }}>
                {tipShape.name}: {full(byA3.get(tip.a3)?.[key] ?? 0)} {label}
              </p>
            )}
          </div>
          {rows && geo && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
              {[-1, ...Array.from({ length: top + 1 }, (_, i) => i)].map((i) => (
                <span key={i} className="flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-4 rounded-sm" style={{ background: i < 0 ? NONE : RAMP[i] }} />
                  {i < 0 ? "none" : classLabel(i, i === top)}
                </span>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-gray-500">A high count is not the same as complete data. Boundaries (Natural Earth) are for reference only and imply no view on disputed borders.</p>
        </>
      )}
    </section>
  );
}
