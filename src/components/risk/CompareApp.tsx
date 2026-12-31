"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { compareSources, sourceStatements, listMatrix, listStatements, mineralName, type IeaRow, type ListRow, type UsgsRow, type SourceCompare } from "@/lib/compare";
import { csvWithCredits } from "@/lib/csv";

// Policy and source comparison (/tools/compare): (1) national critical-mineral lists side by side, (2) USGS against IEA for the same
// mineral and stage. Same logic as the compare_sources chat tool (src/lib/compare.ts).

// Two-source categorical colours (dataviz reference palette, dark steps): USGS blue, IEA orange. Presence on a list in blue.
const USGS = "#338ced", IEA = "#e76624", ON = "#338ced";
type Data = { usgs: UsgsRow[]; iea: IeaRow[]; lists: ListRow[]; credits: string[] };

function save(name: string, cols: string[], rows: (string | number | null)[][], credits: string[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csvWithCredits(cols, rows, credits)], { type: "text/csv" }));
  a.download = name;
  a.click();
}

function Dumbbell({ c }: { c: SourceCompare }) {
  const rows = c.rows.slice(0, 12);
  const max = Math.max(10, ...rows.map((r) => Math.max(r.usgsPct ?? 0, r.ieaPct ?? 0))) * 1.05;
  const W = 720, L = 150, R = 40, RH = 26, T = 20, H = T + rows.length * RH + 24;
  const x = (v: number) => L + ((W - L - R) * v) / max;
  const [hover, setHover] = useState<number | null>(null);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * max));
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${c.label}: country shares, USGS vs IEA`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={T - 6} y2={H - 22} stroke="#374151" strokeWidth={0.5} /><text x={x(t)} y={H - 8} textAnchor="middle" fontSize={10} fill="#9ca3af">{t}%</text></g>)}
        {rows.map((r, i) => {
          const y = T + i * RH + RH / 2;
          const a = r.usgsPct, b = r.ieaPct;
          return (
            <g key={r.iso3} onMouseEnter={() => setHover(i)}>
              <rect x={0} y={y - RH / 2} width={W} height={RH} fill={hover === i ? "#1f2937" : "transparent"} />
              <text x={L - 8} y={y + 4} textAnchor="end" fontSize={11} fill="#e5e7eb">{r.country}</text>
              {a !== null && b !== null && <line x1={x(a)} x2={x(b)} y1={y} y2={y} stroke="#6b7280" strokeWidth={2} />}
              {a !== null && <circle cx={x(a)} cy={y} r={5} fill={USGS} stroke="#030712" strokeWidth={2} />}
              {b !== null && <rect x={x(b) - 5} y={y - 5} width={10} height={10} rx={2} fill={IEA} stroke="#030712" strokeWidth={2} />}
              <text x={x(Math.max(a ?? 0, b ?? 0)) + 10} y={y + 4} fontSize={10} fill="#9ca3af">{r.diffPts !== null ? `${r.diffPts > 0 ? "+" : ""}${r.diffPts} pts` : a === null ? "IEA only" : "USGS only"}</text>
            </g>
          );
        })}
      </svg>
      {hover !== null && rows[hover] && (
        <div className="pointer-events-none absolute right-2 top-2 rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs">
          <div className="font-medium">{rows[hover].country}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: USGS }} />USGS {rows[hover].usgsPct ?? "–"}%{rows[hover].usgsKt !== null ? ` (${rows[hover].usgsKt} kt)` : ""}</div>
          <div><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: IEA }} />IEA {rows[hover].ieaPct ?? "–"}%{rows[hover].ieaKt !== null ? ` (${rows[hover].ieaKt} kt)` : ""}</div>
        </div>
      )}
      <div className="mt-1 flex gap-4 text-xs text-gray-300">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: USGS }} />USGS Mineral Commodity Summaries {c.usgsYear + 1} ({c.usgsYear} estimates)</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: IEA }} />IEA Global Critical Minerals Outlook (2025 base year)</span>
      </div>
    </div>
  );
}

export function CompareApp() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"lists" | "sources">("lists");
  const [pair, setPair] = useState("ree-mining");
  const [off, setOff] = useState<string[]>([]);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("tab") === "sources") setTab("sources");
    if (p.get("pair")) setPair(p.get("pair")!);
    fetch("/api/compare").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Could not load the comparison data. Please reload the page."));
  }, []);
  useEffect(() => {
    const u = new URL(window.location.href);
    u.searchParams.set("tab", tab);
    if (tab === "sources") u.searchParams.set("pair", pair); else u.searchParams.delete("pair");
    window.history.replaceState(null, "", u.toString());
  }, [tab, pair]);

  const cs = useMemo(() => (data ? compareSources(data.usgs, data.iea) : []), [data]);
  const sel = cs.find((c) => c.key === pair) ?? cs[0];
  const srcStatements = useMemo(() => (sel ? sourceStatements([sel]).slice(1) : []), [sel]);
  const overall = useMemo(() => (cs.length ? sourceStatements(cs)[0] : ""), [cs]);
  const mx = useMemo(() => (data ? listMatrix(data.lists) : null), [data]);
  const shown = useMemo(() => (mx ? mx.lists.filter((l) => !off.includes(l.id)) : []), [mx, off]);
  const lStatements = useMemo(() => (mx && shown.length ? listStatements(mx, shown.map((l) => l.id)) : []), [mx, shown]);
  const rows = useMemo(() => (mx ? mx.minerals.map((m) => ({ ...m, n: m.on.filter((i) => shown.some((l) => l.id === i)).length })).filter((m) => m.n > 0).sort((a, b) => b.n - a.n || mineralName(a.key).localeCompare(mineralName(b.key))) : []), [mx, shown]);

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Policy and source comparison</h1>
        <p className="text-xs text-gray-400">Which governments call which minerals critical, and where the main data sources agree or differ.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/graph" className="text-pink-300 hover:underline">Knowledge graph</Link><Link href="/tools/exposure" className="text-violet-300 hover:underline">Country exposure</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {(["lists", "sources"] as const).map((t) => <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`rounded border px-3 py-1 ${tab === t ? "border-amber-600 bg-amber-950/40 text-amber-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{t === "lists" ? "Critical-mineral lists" : "USGS vs IEA"}</button>)}
        </div>
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        {data && tab === "sources" && sel && (
          <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300"><summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary><ul className="mt-2 list-disc space-y-1 pl-5"><li>USGS shares are of its world figure including &quot;other countries&quot;; countries it withholds are left out. IEA shares are of its world total; the IEA names its six or so largest producers and groups the rest.</li><li>Disagreement = half the sum of share differences over countries both sources name (0 = identical).</li><li>{data.credits.join("; ")}.</li></ul></details>
        )}
        {!data && !error && <WorkingPanel label="Loading policies and sources" />}

        {data && tab === "lists" && mx && (
          mx.lists.length === 0 ? <p className="text-sm text-gray-400">The list comparison is not loaded yet.</p> : (
            <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
              <div className="overflow-auto rounded border border-gray-800 bg-gray-900/50 p-2">
                <div className="mb-2 flex items-center gap-2 text-xs"><span className="text-gray-400">{rows.length} minerals on {shown.length} lists. Click a column heading to leave a list out.</span>
                  <button onClick={() => save("critical_mineral_lists.csv", ["Mineral", ...shown.map((l) => `${l.jurisdiction} ${l.list} (${l.year})`), "Lists"], rows.map((m) => [mineralName(m.key), ...shown.map((l) => (m.published[l.id] ?? []).join("; ") || null), m.n]), data.credits)} className="ml-auto rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800">CSV</button></div>
                <table className="border-separate border-spacing-[2px] text-[11px]">
                  <thead><tr>
                    <th className="sticky left-0 top-0 z-20 bg-gray-950 px-2 text-left align-bottom font-medium text-gray-400">Mineral (lists)</th>
                    {mx.lists.map((l) => (
                      <th key={l.id} className="sticky top-0 z-10 h-40 w-8 min-w-8 max-w-8 bg-gray-950 p-0 align-bottom font-normal">
                        <button onClick={() => setOff(off.includes(l.id) ? off.filter((x) => x !== l.id) : [...off, l.id])} title={`${l.jurisdiction} - ${l.list} (${l.year}), ${l.count} entries${l.doc_title ? `\nSource: library document ${l.document_id}, ${l.doc_title}` : ""}\nClick to ${off.includes(l.id) ? "include" : "leave out"}`}
                          className={`flex h-40 w-8 items-end justify-center pb-1 ${off.includes(l.id) ? "text-gray-600 line-through" : "text-gray-300 hover:text-white"}`}>
                          <span className="rotate-180 whitespace-nowrap [writing-mode:vertical-rl]"><b>{l.jurisdiction}</b> {l.list.length > 26 ? l.list.slice(0, 24) + "…" : l.list} {l.year}</span>
                        </button>
                      </th>
                    ))}
                  </tr></thead>
                  <tbody>{rows.map((m) => (
                    <tr key={m.key}>
                      <th className="sticky left-0 z-10 whitespace-nowrap bg-gray-950 px-2 text-left font-normal text-gray-200">{mineralName(m.key)} <span className="tabular-nums text-gray-500">{m.n}</span></th>
                      {mx.lists.map((l) => {
                        const pub = m.published[l.id];
                        const dim = off.includes(l.id);
                        return <td key={l.id} className="h-5 w-8 rounded-sm text-center" style={{ background: pub && !dim ? ON : "#111827", opacity: dim ? 0.35 : 1 }} title={pub ? `${l.jurisdiction} ${l.list}: ${pub.join(", ")}` : `Not on ${l.jurisdiction} ${l.list}`}>{pub && pub.length > 1 ? <span className="text-[9px] text-white">{pub.length}</span> : null}</td>;
                      })}
                    </tr>
                  ))}</tbody>
                </table>
                <p className="mt-2 text-xs text-gray-500">Blue: on the list (hover for the wording as published; a number counts elements listed one by one, e.g. individual rare earths). Rows: minerals on the most lists first.</p>
              </div>
              <div className="space-y-3 text-sm">
                <div className="rounded border border-gray-800 bg-gray-900/50 p-3"><div className="mb-2 font-medium">What the lists show</div><ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{lStatements.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
                <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300"><summary className="cursor-pointer text-sm text-gray-200">Sources</summary><ul className="mt-2 list-disc space-y-1 pl-5">{mx.lists.map((l) => <li key={l.id}><b>{l.jurisdiction}</b> {l.list} ({l.year}): {l.doc_title ? `library document ${l.document_id}, ${l.doc_title}` : "source document not recorded"}</li>)}</ul></details>
              </div>
            </div>
          )
        )}

        {data && tab === "sources" && sel && (
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <select aria-label="Mineral and stage" className="rounded border border-gray-700 bg-gray-900 px-2 py-1" value={sel.key} onChange={(e) => setPair(e.target.value)}>{cs.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
                <span className="text-xs text-gray-400">World: USGS {sel.usgsWorldKt.toLocaleString("en-US")} kt · IEA {sel.ieaWorldKt.toLocaleString("en-US")} kt ({sel.worldDiffPct > 0 ? "+" : ""}{sel.worldDiffPct}%) · disagreement {sel.dissimilarityPts} points</span>
                <button onClick={() => save(`usgs_vs_iea_${sel.key}.csv`, ["Country", "USGS share (%)", "IEA share (%)", "Difference (points)", "USGS (kt)", "IEA (kt)"], sel.rows.map((r) => [r.country, r.usgsPct, r.ieaPct, r.diffPts, r.usgsKt, r.ieaKt]), data.credits)} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">CSV</button>
              </div>
              <Dumbbell c={sel} />
              <table className="mt-3 w-full text-xs">
                <thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Mineral and stage</th><th className="text-right font-medium">USGS world</th><th className="text-right font-medium">IEA world</th><th className="text-right font-medium">Difference</th><th className="text-right font-medium" title="Half the sum of share differences over countries both name">Disagreement</th><th className="pl-3 text-left font-medium">Largest producer</th></tr></thead>
                <tbody>{cs.map((c) => (
                  <tr key={c.key} onClick={() => setPair(c.key)} className={`cursor-pointer border-t border-gray-800 ${c.key === sel.key ? "bg-gray-800/60" : "hover:bg-gray-800/30"}`}>
                    <td className="py-1">{c.label}</td><td className="text-right tabular-nums">{c.usgsWorldKt.toLocaleString("en-US")} kt</td><td className="text-right tabular-nums">{c.ieaWorldKt.toLocaleString("en-US")} kt</td>
                    <td className="text-right tabular-nums">{c.worldDiffPct > 0 ? "+" : ""}{c.worldDiffPct}%</td><td className="text-right tabular-nums">{c.dissimilarityPts} pts</td>
                    <td className="pl-3">{c.sameLeader ? `${c.usgsLeader} (both)` : `${c.usgsLeader} / ${c.ieaLeader}`}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="space-y-3 text-sm">
              <div className="rounded border border-gray-800 bg-gray-900/50 p-3"><div className="mb-2 font-medium">{sel.label}</div><ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{srcStatements.map((s, i) => <li key={i}>{s}</li>)}</ul><p className="mt-2 text-xs text-gray-400">{overall}</p></div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
