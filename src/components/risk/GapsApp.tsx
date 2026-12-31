"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { computeGaps, gapStatements, bottlenecks, stageLabel, SCENARIOS, SCENARIO_SHORT, YEARS, PAIRS, type DemandRow, type SupplyRow, type GapRow } from "@/lib/gaps";
import { csvWithCredits } from "@/lib/csv";

// Capacity gaps (/tools/capacity-gaps): IEA anticipated supply against IEA demand scenarios for six minerals, by stage and year, with who
// dominates each stage. Same arithmetic as the capacity_gaps chat tool (src/lib/gaps.ts), run in the browser.

// Diverging blue (surplus) <-> red (shortfall) around a gray midpoint (dataviz reference palette, dark steps); capped at +/-50%.
const MID = [0x38, 0x38, 0x38], BLUE = [0x33, 0x8c, 0xed], RED = [0xeb, 0x62, 0x63];
function cellColor(b: number) {
  const t = Math.min(1, Math.abs(b) / 50);
  const pole = b < 0 ? RED : BLUE;
  const c = MID.map((m, i) => Math.round(m + (pole[i] - m) * t));
  return `rgb(${c.join(",")})`;
}
// Series colours for the detail chart (categorical order: blue, orange, aqua for supply; demand in gray dashes, selected scenario in yellow).
const MINE = "#338ced", REFINE = "#e76624", BATTERY = "#00a888", DEMAND_SEL = "#d28e05", DEMAND = "#6b7280";

type Data = { supply: SupplyRow[]; demand: DemandRow[]; credits: string[] };
const fmtKt = (x: number) => (x >= 1000 ? `${(x / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} Mt` : `${Math.round(x).toLocaleString("en-US")} kt`);

function DetailChart({ data, label, scenario }: { data: Data; label: string; scenario: string }) {
  const pairs = PAIRS.filter((p) => p.label === label);
  const sm = pairs[0].supplyMineral, dm = pairs[0].demandMineral;
  const W = 720, H = 260, L = 56, R = 120, T = 12, B = 26;
  const supplySeries = pairs.map((p) => ({
    id: p.stage, name: p.stage === "Battery grade" ? "Supply (battery grade)" : `Supply: ${p.stage.toLowerCase()}`, color: p.stage === "Mining" ? MINE : p.stage === "Refining" ? REFINE : BATTERY, dash: undefined as string | undefined, width: 2,
    pts: YEARS.map((y) => data.supply.find((x) => x.mineral === sm && x.stage === p.stage && x.year === y && x.row_kind === "total" && x.unit === "kt")?.value ?? null),
  }));
  const demandSeries = SCENARIOS.map((s) => ({
    id: s, name: `Demand: ${SCENARIO_SHORT[s]}`, color: s === scenario ? DEMAND_SEL : DEMAND, dash: "5 3", width: s === scenario ? 2.5 : 1.5,
    pts: YEARS.map((y) => data.demand.find((x) => x.mineral === dm && x.year === y && x.scenario === (y === 2025 ? "Base year 2025" : s))?.value ?? null),
  }));
  const all = [...supplySeries, ...demandSeries];
  const max = Math.max(...all.flatMap((s) => s.pts.filter((v): v is number => v !== null))) * 1.08;
  const x = (i: number) => L + ((W - L - R) * i) / (YEARS.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const ends = all.map((s) => ({ ...s, yy: y(s.pts[s.pts.length - 1] ?? 0) })).sort((a, b) => a.yy - b.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 11) ends[i].yy = ends[i - 1].yy + 11;
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${label}: anticipated supply and demand, 2025-2040`}
        onMouseMove={(e) => { const b = ref.current!.getBoundingClientRect(); const px = ((e.clientX - b.left) / b.width) * W; const i = Math.round(((px - L) / (W - L - R)) * (YEARS.length - 1)); setHover(i >= 0 && i < YEARS.length ? i : null); }}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#374151" strokeWidth={0.5} /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#9ca3af">{fmtKt(t)}</text></g>)}
        {YEARS.map((yr, i) => <text key={yr} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="#9ca3af">{yr}</text>)}
        {all.map((s) => <path key={s.id} d={s.pts.map((v, i) => (v === null ? "" : `${i ? "L" : "M"}${x(i)},${y(v)}`)).join("")} fill="none" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash} />)}
        {all.map((s) => s.pts.map((v, i) => (v === null ? null : <circle key={`${s.id}${i}`} cx={x(i)} cy={y(v)} r={hover === i ? 4.5 : 3} fill={s.color} stroke="#030712" strokeWidth={1.5} />)))}
        {ends.map((s) => <text key={s.id} x={W - R + 6} y={s.yy + 3} fontSize={10} fill="#d1d5db">{s.name.replace("Demand: ", "").replace("Supply: ", "")}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#6b7280" />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-2 rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs" style={{ left: `${Math.min(62, (100 * x(hover)) / W + 2)}%` }}>
          <div className="text-gray-400">{YEARS[hover]}</div>
          {all.map((s) => s.pts[hover] !== null && <div key={s.id} className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}: <span className="tabular-nums">{fmtKt(s.pts[hover]!)}</span></div>)}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-gray-300">
        {all.map((s) => <span key={s.id} className="flex items-center gap-1.5"><svg width="16" height="4"><line x1="0" x2="16" y1="2" y2="2" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} /></svg>{s.name}</span>)}
      </div>
    </div>
  );
}

function Suppliers({ data, label }: { data: Data; label: string }) {
  const pairs = PAIRS.filter((p) => p.label === label);
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {pairs.map((p) => {
        const rows = (yr: number) => {
          const rs = data.supply.filter((x) => x.mineral === p.supplyMineral && x.stage === p.stage && x.year === yr && (x.row_kind === "country" || x.row_kind === "rest_of_world") && x.unit === "kt");
          const t = rs.reduce((a, x) => a + x.value, 0);
          return rs.sort((a, b) => b.value - a.value).map((x) => ({ c: x.row_kind === "rest_of_world" ? "Rest of world" : x.country, s: t > 0 ? (100 * x.value) / t : 0 }));
        };
        const a = rows(2025), b = new Map(rows(2040).map((r) => [r.c, r.s]));
        return (
          <div key={p.key}>
            <div className="mb-1 text-xs text-gray-400">{p.stage === "Battery grade" ? "Battery-grade supply" : p.stage}: share of supply, 2025 → 2040 (IEA base case)</div>
            <table className="w-full text-xs">
              <tbody>{a.map((r) => (
                <tr key={r.c} className="border-t border-gray-800">
                  <td className="py-0.5">{r.c}</td>
                  <td className="w-1/2 py-0.5"><div className="h-2 rounded-sm bg-gray-400" style={{ width: `${Math.min(100, r.s)}%` }} /></td>
                  <td className="pl-2 text-right tabular-nums">{r.s.toFixed(0)}%</td>
                  <td className="pl-2 text-right tabular-nums text-gray-400">{b.has(r.c) ? `${b.get(r.c)!.toFixed(0)}%` : "–"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

export function GapsApp() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scenario, setScenario] = useState<string>(SCENARIOS[0]);
  const [sel, setSel] = useState("Lithium");

  useEffect(() => {
    fetch("/api/capacity-gaps").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Could not load the capacity data. Please reload the page."));
  }, []);
  const rows = useMemo(() => (data ? computeGaps(data.supply, data.demand, scenario) : []), [data, scenario]);
  const statements = useMemo(() => gapStatements(rows, scenario), [rows, scenario]);
  const bn = useMemo(() => new Set(bottlenecks(rows).map((r) => r.key)), [rows]);
  const download = () => {
    const csv = csvWithCredits(["Mineral and stage", "Scenario", ...YEARS.map((y) => `${y} supply (kt)`), ...YEARS.map((y) => `${y} demand (kt)`), ...YEARS.map((y) => `${y} balance (%)`), "Largest supplier 2025", "Share 2025 (%)", "Largest supplier 2040", "Share 2040 (%)"],
      rows.map((r) => [stageLabel(r), SCENARIO_SHORT[scenario], ...YEARS.map((y) => r.cells.find((c) => c.year === y)?.supply ?? ""), ...YEARS.map((y) => r.cells.find((c) => c.year === y)?.demand ?? ""), ...YEARS.map((y) => r.cells.find((c) => c.year === y)?.balancePct ?? ""), r.leader.country, r.leader.sharePct, r.leader2040.country, r.leader2040.sharePct]),
      data?.credits ?? []);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "capacity_gaps_iea.csv";
    a.click();
  };
  const labels = [...new Set(PAIRS.map((p) => p.label))];

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Capacity gaps</h1>
        <p className="text-xs text-gray-400">Will planned mines and refineries keep up with demand? IEA anticipated supply against its demand scenarios, 2025-2040.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/risk/simulator" className="text-amber-300 hover:underline">Simulator</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300">
          <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Supply</b>: IEA Global Critical Minerals Outlook 2026, base case - output from operating mines and plants plus announced projects judged likely to go ahead. It is not a capacity ceiling: more projects can be found and built.</li>
            <li><b>Demand</b>: IEA total demand for the mineral (battery-grade demand for graphite) under Stated Policies, Current Policies or High Demand; 2025 is the IEA base year.</li>
            <li><b>Balance</b> = supply ÷ demand − 1. A stage is flagged short when it falls 5% or more below demand from 2030 on, and a bottleneck when it is also dominated by one country (60% or more of supply) or is 20% or more short.</li>
            <li><b>Not in supply</b>: recycling and scrap (large for copper), stocks and unreported output, which is why some 2025 balances are below zero. Natural graphite mining is left out because total graphite demand includes synthetic graphite.</li>
            <li>A gap is the room left for new projects, recycling or lower demand. It is not a forecast of shortages or prices: markets adjust through prices, substitution and new supply.</li>
            {data && <li><b>Credits</b>: {data.credits.join("; ")}.</li>}
          </ul>
        </details>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-400">Demand scenario:</span>
          {SCENARIOS.map((s) => <button key={s} onClick={() => setScenario(s)} aria-pressed={s === scenario} className={`rounded border px-3 py-1 ${s === scenario ? "border-amber-600 bg-amber-950/40 text-amber-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{SCENARIO_SHORT[s]}</button>)}
          <button onClick={download} disabled={!data} className="ml-auto rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Download CSV</button>
        </div>
        {!data && !error && <WorkingPanel label="Loading capacity figures" />}
        {data && (
          <>
            <div className="overflow-x-auto rounded border border-gray-800 bg-gray-900/50 p-3">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="text-xs text-gray-400">
                  <tr><th className="py-1 text-left font-medium">Mineral and stage</th>{YEARS.map((y) => <th key={y} className="px-1 text-center font-medium">{y}{y === 2025 ? " (actual)" : ""}</th>)}<th className="pl-3 text-right font-medium" title="Change in the balance from 2025 to 2040, in percentage points">Change to 2040</th><th className="pl-3 text-left font-medium">Largest supplier (2025 → 2040)</th><th className="pl-3 text-left font-medium">Flags</th></tr>
                </thead>
                <tbody>{rows.map((r: GapRow) => (
                  <tr key={r.key} onClick={() => setSel(r.label)} className={`cursor-pointer border-t border-gray-800 ${sel === r.label ? "bg-gray-800/60" : "hover:bg-gray-800/30"}`}>
                    <td className="py-1 pr-2">{bn.has(r.key) && <span title="Bottleneck: short of demand after 2025 and either dominated by one country or 20% or more short" className="mr-1 text-red-300">▲</span>}{stageLabel(r)}</td>
                    {YEARS.map((y) => {
                      const c = r.cells.find((z) => z.year === y);
                      return <td key={y} className="px-1 py-1"><div className="rounded px-2 py-1 text-center tabular-nums text-white" style={{ background: c ? cellColor(c.balancePct) : "transparent" }} title={c ? `Supply ${fmtKt(c.supply)} vs demand ${fmtKt(c.demand)}` : ""}>{c ? `${c.balancePct > 0 ? "+" : ""}${c.balancePct.toFixed(0)}%` : "–"}</div></td>;
                    })}
                    <td className="pl-3 text-right tabular-nums text-gray-300">{r.shift2040 !== null ? `${r.shift2040 > 0 ? "+" : ""}${r.shift2040.toFixed(0)} pts` : "–"}</td>
                    <td className="pl-3 text-xs text-gray-300">{r.leader.country} {r.leader.sharePct.toFixed(0)}%{r.leader2040.country && ` → ${r.leader2040.country === r.leader.country ? "" : r.leader2040.country + " "}${r.leader2040.sharePct.toFixed(0)}%`}</td>
                    <td className="pl-3 text-xs">{r.flags.map((f) => <span key={f} className="mr-1 inline-block rounded border border-gray-700 px-1.5 text-gray-300">{f}</span>)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <p className="mt-2 text-xs text-gray-500">Cells: anticipated supply as a % above (blue) or below (red) demand. ▲ bottleneck. Click a row for the detail. 2025 gaps mostly reflect recycling, stocks and unreported output, which IEA supply leaves out; watch the change to 2040.</p>
            </div>

            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">Supply and demand:</span>
                  <select className="rounded border border-gray-700 bg-gray-900 px-2 py-1 text-sm" value={sel} onChange={(e) => setSel(e.target.value)}>{labels.map((l) => <option key={l}>{l}</option>)}</select>
                </div>
                <DetailChart data={data} label={sel} scenario={scenario} />
                <div className="mt-3"><Suppliers data={data} label={sel} /></div>
                {PAIRS.filter((p) => p.label === sel && p.note).map((p) => <p key={p.key} className="mt-2 text-xs text-gray-400">{p.note}</p>)}
              </div>
              <div className="rounded border border-gray-800 bg-gray-900/50 p-3 text-sm">
                <div className="mb-2 font-medium">What it shows ({SCENARIO_SHORT[scenario]})</div>
                <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{statements.map((s, i) => <li key={i}>{s}</li>)}</ul>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
