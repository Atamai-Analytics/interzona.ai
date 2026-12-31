"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { heatMatrix, heatKey, meanOf, usd, MAJOR_USD_M, HIGH, type Basis, type ExpRow, type ExpSummary, type HeatCell } from "@/lib/exposure";
import { csvWithCredits } from "@/lib/csv";

// Exposure heat map (/tools/exposure/heatmap): importers (rows) x minerals (columns), each cell the country exposure score (0-100) of the
// importer's highest-scoring stage for that mineral. Same scores as /tools/exposure and the country_exposure chat tool (src/lib/exposure.ts).

// Sequential single hue (dataviz reference blue), dark surface: low scores sit near the surface, high scores are bright.
const STOPS: [number, number[]][] = [[0, [0x1b, 0x2a, 0x3d]], [50, [0x33, 0x8c, 0xed]], [100, [0xcf, 0xe3, 0xfb]]];
function heat(v: number) {
  const x = Math.max(0, Math.min(100, v));
  const i = x <= 50 ? 0 : 1;
  const [a, ca] = STOPS[i], [b, cb] = STOPS[i + 1];
  const t = (x - a) / (b - a);
  return `rgb(${ca.map((c, k) => Math.round(c + (cb[k] - c) * t)).join(",")})`;
}
const ink = (v: number) => (v >= 62 ? "#0b1220" : "#e5e7eb");

type Data = { summary: ExpSummary[]; rows: ExpRow[]; credits: string[] };

export function HeatMapApp() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [basis, setBasis] = useState<Basis>("2024");
  const [majorOnly, setMajorOnly] = useState(true);
  const [hover, setHover] = useState<{ c: HeatCell; name: string; label: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("b") === "2025") setBasis("2025");
    fetch("/api/exposure?view=matrix").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Could not load the exposure data. Please reload the page."));
  }, []);
  useEffect(() => {
    const u = new URL(window.location.href);
    if (basis === "2025") u.searchParams.set("b", "2025"); else u.searchParams.delete("b");
    window.history.replaceState(null, "", u.toString());
  }, [basis]);

  const h = useMemo(() => (data ? heatMatrix(data.rows, data.summary, basis, majorOnly ? MAJOR_USD_M : 0) : null), [data, basis, majorOnly]);
  const other: Basis = basis === "2025" ? "2024" : "2025";
  const bq = basis === "2025" ? "&b=2025" : "";

  const download = () => {
    if (!h || !data) return;
    const csv = csvWithCredits(["Importer", "Imports (US$m/yr, 2022-24)", "Mean score", ...h.minerals.map((m) => m.label)],
      h.importers.map((s) => [s.importer_name, s.imports_usd_m, meanOf(s, basis), ...h.minerals.map((m) => h.cells.get(heatKey(s.importer, m.key))?.score ?? "")]), data.credits);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `exposure_heatmap_${basis}.csv`;
    a.click();
  };
  const onCell = (e: React.MouseEvent, c: HeatCell, name: string, label: string) => {
    const b = box.current!.getBoundingClientRect();
    setHover({ c, name, label, x: e.clientX - b.left + box.current!.scrollLeft, y: e.clientY - b.top + box.current!.scrollTop });
  };

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/exposure" className="text-sm text-gray-400 hover:text-gray-200">← Country exposure</Link>
        <h1 className="text-lg font-semibold">Exposure heat map</h1>
        <p className="text-xs text-gray-400">Each importer&apos;s exposure score (0-100) for each mineral: restricted suppliers and supplier concentration in its imports.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/risk" className="text-sky-300 hover:underline">Supply risk</Link><Link href="/tools/capacity-gaps" className="text-sky-300 hover:underline">Capacity gaps</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-3 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-400">Restrictions counted:</span>
          {(["2024", "2025"] as Basis[]).map((b) => <button key={b} onClick={() => setBasis(b)} aria-pressed={b === basis} className={`rounded border px-3 py-1 ${b === basis ? "border-amber-600 bg-amber-950/40 text-amber-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{b === "2024" ? "In force in 2024 (OECD)" : "Plus 2025 measures"}</button>)}
          <label className="ml-3 flex items-center gap-1.5 text-xs text-gray-300"><input type="checkbox" checked={majorOnly} onChange={(e) => setMajorOnly(e.target.checked)} />Major importers only (US$1bn+ a year)</label>
          <div className="ml-auto flex items-center gap-2 text-xs text-gray-400">
            <span>0</span><div className="h-3 w-40 rounded-sm" style={{ background: `linear-gradient(90deg, ${heat(0)}, ${heat(50)}, ${heat(100)})` }} aria-hidden /><span>100</span>
            <span className="ml-1">score · blank = not imported</span>
            <button onClick={download} disabled={!h} className="ml-2 rounded border border-gray-700 px-2 py-1 hover:bg-gray-800">Download CSV</button>
          </div>
        </div>
        {!h && !error && <WorkingPanel label="Loading the heat map" />}
        {h && (
          <div ref={box} className="relative max-h-[78vh] overflow-auto rounded border border-gray-800 bg-gray-900/50" onMouseLeave={() => setHover(null)}>
            <table className="table-fixed border-separate border-spacing-[2px] text-[11px]">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-20 bg-gray-950 px-2 text-left align-bottom font-medium text-gray-400">Importer <span className="font-normal">(mean)</span></th>
                  {h.minerals.map((m) => (
                    <th key={m.key} className="sticky top-0 z-10 h-32 w-7 min-w-7 max-w-7 bg-gray-950 p-0 align-bottom font-normal">
                      <div className="flex h-32 w-7 items-end justify-center pb-1">
                      <Link href={`/tools/exposure?m=${m.key}${bq}`} title={`${m.label}: mean ${m.mean} across ${m.n} importers - compare importers`} className="rotate-180 whitespace-nowrap text-gray-300 [writing-mode:vertical-rl] hover:text-white hover:underline">{m.label.replace(/ \(.*\)$/, "")}</Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {h.importers.map((s) => (
                  <tr key={s.importer}>
                    <th className="sticky left-0 z-10 whitespace-nowrap bg-gray-950 px-2 text-left font-normal">
                      <Link href={`/tools/exposure?c=${s.importer}${bq}`} className="text-gray-200 hover:underline">{s.importer_name.replace(/ \(BACI.*\)$/, "")}</Link>
                      <span className="ml-1.5 tabular-nums text-gray-500">{meanOf(s, basis).toFixed(0)}</span>
                    </th>
                    {h.minerals.map((m) => {
                      const c = h.cells.get(heatKey(s.importer, m.key));
                      if (!c) return <td key={m.key} className="h-6 w-7 min-w-7 max-w-7 rounded-sm" />;
                      return (
                        <td key={m.key} className={`h-6 w-7 min-w-7 max-w-7 cursor-pointer rounded-sm text-center tabular-nums ${c.other !== c.score ? "outline outline-1 -outline-offset-2 outline-amber-400/70" : ""}`}
                          style={{ background: heat(c.score), color: ink(c.score) }}
                          onMouseMove={(e) => onCell(e, c, s.importer_name, m.label)}
                          onMouseEnter={(e) => onCell(e, c, s.importer_name, m.label)}
                          onClick={() => (window.location.href = `/tools/exposure?c=${s.importer}${bq}`)}
                          aria-label={`${s.importer_name}, ${m.label}: ${c.score}`}>
                          {c.score}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {hover && (
              <div className="pointer-events-none absolute z-30 w-72 rounded border border-gray-700 bg-gray-900/95 px-2 py-1.5 text-xs" style={{ left: Math.min(hover.x + 14, (box.current?.scrollWidth ?? 1000) - 300), top: hover.y + 14 }}>
                <div className="font-medium">{hover.name} · {hover.label}</div>
                <div className="text-gray-300">Score {hover.c.score} <span className="text-gray-500">({other}: {hover.c.other})</span>, {hover.c.stage}</div>
                <div className="text-gray-300">Imports {usd(hover.c.imports_usd_m)}/yr; {Math.round(hover.c.topPct)}% from {hover.c.top}</div>
                <div className="text-gray-300">{Math.round(hover.c.restrictedPct)}% from suppliers with export restrictions</div>
              </div>
            )}
          </div>
        )}
        {h && (
          <p className="text-xs text-gray-500">
            Rows: importers by mean score ({h.importers.length}); columns: minerals by mean score across these importers. Each cell is the highest-scoring stage with imports of US$1m a year or more. Cells outlined in amber change when {basis === "2024" ? "2025 measures are counted" : "only 2024 restrictions are counted"}. Score {HIGH}+ is high. Click a country or a cell for the detail, or a mineral to compare importers. Trade by value, 2022-24; a screen of dependence, not a forecast. Credits: {data?.credits.join("; ")}.
          </p>
        )}
      </main>
    </div>
  );
}
