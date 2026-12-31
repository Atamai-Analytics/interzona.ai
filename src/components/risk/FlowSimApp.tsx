"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { simulate, describe, DEFAULT_PARAMS, stageName, type Disruption, type FlowNetwork, type FlowParams, type FlowResult } from "@/lib/flowsim";
import { csvWithCredits } from "@/lib/csv";
import { encodeScenario, decodeScenario } from "@/lib/flowbrief";

// Supply-chain simulator (/tools/risk/simulator): the rare-earth flow network (markets.flow_nodes / flow_edges via /api/risk/flow) and a daily
// stock-and-flow simulation that runs in the browser (src/lib/flowsim.ts, the same code as the chat's flow_simulation tool), so every change
// to a scenario or an assumption re-runs at once.

type D = Disruption & { uid: number };
const YEARS = [2025, 2030, 2035, 2040];
const STAGES = ["mine", "refine", "magnet"] as const;
const NEXT: Record<string, string> = { mine: "refine", refine: "magnet", magnet: "use" };
// Chart colours follow the region, never its rank (dataviz reference palette, dark steps; validated order).
const REGION_COLOR: Record<string, string> = { EU: "#338ced", USA: "#e76624", JPN: "#00a888", KOR: "#d28e05", IND: "#e24d8b", MEX: "#0aac23", VNM: "#9887ef", THA: "#eb6263" };
const CHART_REGIONS = Object.keys(REGION_COLOR);
const WORLD = "#9ca3af";
const CUT = "#eb6263";

let uidSeq = 1;
const PRESETS: { id: string; label: string; kind: "Shocks" | "Structural"; ds: Omit<D, "uid">[]; note: string }[] = [
  { id: "cn-magnet-ban", label: "China halts magnet exports", kind: "Shocks", note: "Full stop of Chinese NdFeB magnet exports; Chinese home use continues.", ds: [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100 }] },
  { id: "cn-oxide-licence", label: "China licenses oxide exports (50%)", kind: "Shocks", note: "Half of China's separated oxide and metal exports held up by licensing, as in April 2025.", ds: [{ country: "CHN", stage: "refine", kind: "export_cut", pct: 50 }] },
  { id: "cn-everything", label: "China halts all rare-earth exports", kind: "Shocks", note: "Oxides, metals and magnets.", ds: [{ country: "CHN", stage: "all", kind: "export_cut", pct: 100 }] },
  { id: "mm-halt", label: "Myanmar mining stops", kind: "Shocks", note: "Conflict or border closure stops Kachin ionic-clay mining. The model treats Nd, Pr, Dy and Tb as one basket; Myanmar supplies a far larger share of dysprosium and terbium, so for those the effect would be bigger than shown.", ds: [{ country: "MMR", stage: "mine", kind: "output_cut", pct: 100 }] },
  { id: "lynas-outage", label: "Malaysia refinery outage, 90 days", kind: "Shocks", note: "Lynas Kuantan offline for three months.", ds: [{ country: "MYS", stage: "refine", kind: "output_cut", pct: 100, durationDays: 90 }] },
  { id: "cn-ban-allies", label: "China magnet ban, EU and Japan exempt", kind: "Structural", note: "A targeted ban that spares some buyers.", ds: [{ country: "CHN", stage: "magnet", kind: "export_cut", pct: 100, exempt: ["EU", "JPN"] }] },
];

const fmt = (x: number) => (Math.abs(x) >= 10 ? x.toFixed(0) : x.toFixed(1));

function LineChart({ res, regions, names, days }: { res: FlowResult; regions: string[]; names: Record<string, string>; days: number }) {
  const W = 760, H = 260, L = 40, R = 90, T = 12, B = 28;
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const x = (d: number) => L + ((W - L - R) * d) / Math.max(1, days - 1);
  const y = (v: number) => T + ((H - T - B) * (100 - v)) / 100;
  const path = (get: (i: number) => number) => res.series.map((s, i) => `${i ? "L" : "M"}${x(s.day).toFixed(1)},${y(get(i)).toFixed(1)}`).join("");
  const lines = [{ id: "world", name: "World", color: WORLD, get: (i: number) => res.series[i].world }, ...regions.map((r) => ({ id: r, name: names[r] ?? r, color: REGION_COLOR[r], get: (i: number) => res.series[i].regions[r] ?? 100 }))];
  const ticks = [0, 25, 50, 75, 100];
  const xt = Array.from({ length: Math.floor(days / 30) + 1 }, (_, i) => i * 30).filter((d) => d < days);
  const move = (e: React.MouseEvent) => {
    const b = ref.current?.getBoundingClientRect();
    if (!b) return;
    const px = ((e.clientX - b.left) / b.width) * W;
    const d = Math.round(((px - L) / (W - L - R)) * (days - 1));
    setHover(d >= 0 && d < days ? d : null);
  };
  // direct labels at the line ends, nudged apart
  const ends = lines.map((l) => ({ ...l, yy: y(l.get(res.series.length - 1)) })).sort((a, b) => a.yy - b.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 12) ends[i].yy = ends[i - 1].yy + 12;
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseMove={move} onMouseLeave={() => setHover(null)} role="img" aria-label="Share of normal daily demand met, by day">
        {ticks.map((t) => (
          <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#374151" strokeWidth={0.5} /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#9ca3af">{t}%</text></g>
        ))}
        {xt.map((d) => <text key={d} x={x(d)} y={H - 10} textAnchor="middle" fontSize={10} fill="#9ca3af">day {d}</text>)}
        {lines.map((l) => <path key={l.id} d={path(l.get)} fill="none" stroke={l.color} strokeWidth={l.id === "world" ? 2 : 2} strokeDasharray={l.id === "world" ? "4 3" : undefined} />)}
        {ends.map((l) => <text key={l.id} x={W - R + 6} y={l.yy + 3} fontSize={10} fill="#d1d5db">{l.name}</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#6b7280" strokeWidth={1} />}
        {hover !== null && lines.map((l) => <circle key={l.id} cx={x(hover)} cy={y(l.get(hover))} r={4} fill={l.color} stroke="#030712" strokeWidth={2} />)}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-2 rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs" style={{ left: `${Math.min(70, (100 * x(hover)) / W + 2)}%` }}>
          <div className="text-gray-400">Day {hover}</div>
          {lines.map((l) => <div key={l.id} className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full" style={{ background: l.color }} /> {l.name}: <span className="tabular-nums">{fmt(l.get(hover))}%</span></div>)}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-gray-300">
        {lines.map((l) => <span key={l.id} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: l.color }} />{l.name}</span>)}
      </div>
    </div>
  );
}

/** The network as four columns (mining, refining, magnets, use); band widths are annual kt; bands cut by the scenario in red. */
function FlowDiagram({ net, ds }: { net: FlowNetwork; ds: Disruption[] }) {
  const cols = ["mine", "refine", "magnet", "use"];
  const W = 980, H = 440, colW = 14, T = 22;
  const nodes = cols.map((c) => net.nodes.filter((n) => n.stage === c || (c === "mine" && n.stage === "feed")).sort((a, b) => b.kt - a.kt));
  const total = Math.max(...nodes.map((ns) => ns.reduce((a, n) => a + n.kt, 0)));
  const gap = 6;
  const scale = (H - T - 10 - gap * 11) / total;
  const pos = new Map<string, { x: number; y: number; h: number; outY: number; inY: number }>();
  nodes.forEach((ns, ci) => {
    let yy = T;
    const xx = 120 + ci * ((W - 260) / 3);
    for (const n of ns) {
      const h = Math.max(2, n.kt * scale);
      pos.set(`${n.stage}:${n.node}`, { x: xx, y: yy, h, outY: yy, inY: yy });
      yy += h + gap;
    }
  });
  const cutOf = (e: FlowNetwork["edges"][number]) => {
    let c = 0;
    for (const d of ds) {
      if (d.country !== e.from_node || !(d.stage === "all" || d.stage === e.from_stage)) continue;
      if (d.kind === "output_cut") c += d.pct;
      else if (e.to_node !== e.from_node && !(d.exempt ?? []).includes(e.to_node)) c += d.pct;
    }
    return Math.min(100, c);
  };
  const edges = [...net.edges].sort((a, b) => (pos.get(`${a.from_stage}:${a.from_node}`)!.y - pos.get(`${b.from_stage}:${b.from_node}`)!.y) || (pos.get(`${a.to_stage}:${a.to_node}`)?.y ?? 0) - (pos.get(`${b.to_stage}:${b.to_node}`)?.y ?? 0));
  const bands = edges.map((e, i) => {
    const a = pos.get(`${e.from_stage}:${e.from_node}`), b = pos.get(`${e.to_stage}:${e.to_node}`);
    if (!a || !b) return null;
    const w = Math.max(0.6, e.kt * scale);
    const y0 = a.outY + w / 2, y1 = b.inY + w / 2;
    a.outY += w; b.inY += w;
    const x0 = a.x + colW, x1 = b.x, mx = (x0 + x1) / 2;
    const cut = cutOf(e);
    return (
      <path key={i} d={`M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`} fill="none" stroke={cut > 0 ? CUT : "#4b5563"} strokeOpacity={cut > 0 ? 0.35 + (0.5 * cut) / 100 : 0.35} strokeWidth={w}>
        <title>{`${e.from_node} → ${e.to_node} (${stageName(e.from_stage)} → ${stageName(e.to_stage)}): ${e.kt.toFixed(2)} kt/yr${cut ? `, ${cut}% cut` : ""}. ${e.note}`}</title>
      </path>
    );
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Rare-earth flow network">
      {cols.map((c, ci) => <text key={c} x={120 + ci * ((W - 260) / 3) + colW / 2} y={12} textAnchor="middle" fontSize={11} fill="#9ca3af">{c === "mine" ? "Mining" : c === "refine" ? "Separation / refining" : c === "magnet" ? "Magnet making" : "Use (region)"}</text>)}
      {bands}
      {[...pos.entries()].map(([k, p]) => {
        const [st, id] = k.split(":");
        const n = net.nodes.find((x) => x.stage === st && x.node === id)!;
        const hit = ds.some((d) => d.country === id && (d.stage === "all" || d.stage === st));
        const left = st === "mine" || st === "feed";
        return (
          <g key={k}>
            <rect x={p.x} y={p.y} width={colW} height={p.h} rx={2} fill={hit ? CUT : st === "feed" ? "#6b7280" : "#d1d5db"}><title>{`${n.name}, ${stageName(st)}: ${n.kt.toFixed(1)} kt/yr (${n.basis}). ${n.source}`}</title></rect>
            {p.h >= 7 && <text x={left ? p.x - 4 : p.x + colW + 4} y={p.y + p.h / 2 + 3} textAnchor={left ? "end" : "start"} fontSize={10} fill="#e5e7eb">{st === "feed" ? "Other feed" : n.name} {n.kt.toFixed(1)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

export function FlowSimApp() {
  const [year, setYear] = useState(2025);
  const [net, setNet] = useState<FlowNetwork | null>(null);
  const [credits, setCredits] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ds, setDs] = useState<D[]>(PRESETS[0].ds.map((d) => ({ ...d, uid: uidSeq++ })));
  const [preset, setPreset] = useState(PRESETS[0].id);
  const [p, setP] = useState<FlowParams>(DEFAULT_PARAMS);
  const [ready, setReady] = useState(false);

  // a scenario link (?s=, from a brief or a shared link) sets the scenario on first load; afterwards the link follows the scenario
  useEffect(() => {
    const sc = decodeScenario(new URLSearchParams(window.location.search).get("s"));
    if (sc) { setYear(sc.year); setDs(sc.ds.map((d) => ({ ...d, uid: uidSeq++ }))); setP(sc.p); setPreset(""); }
    setReady(true);
  }, []);
  const code = useMemo(() => encodeScenario({ year, ds, p }), [year, ds, p]);
  useEffect(() => { if (ready) window.history.replaceState(null, "", `?s=${code}`); }, [code, ready]);
  const [chartRegions, setChartRegions] = useState<string[]>(["EU", "USA", "JPN", "KOR"]);

  useEffect(() => {
    let cancelled = false;
    setNet(null);
    fetch(`/api/risk/flow?year=${year}`)
      .then((r) => r.json())
      .then((j) => { if (cancelled) return; if (j.error) setError(j.error); else { setNet(j.network); setCredits(j.credits ?? []); } })
      .catch(() => !cancelled && setError("Could not load the flow network. Please reload the page."));
    return () => { cancelled = true; };
  }, [year]);

  const res = useMemo(() => (net ? simulate(net, ds, p) : null), [net, ds, p]);
  const statements = useMemo(() => (net && res ? describe(net, ds, p, res) : []), [net, ds, p, res]);
  const names = useMemo(() => Object.fromEntries((net?.nodes ?? []).map((n) => [n.node, n.name])), [net]);
  const nodesAt = (stage: string) => (net?.nodes ?? []).filter((n) => n.stage === stage);

  const setD = (uid: number, patch: Partial<D>) => { setPreset(""); setDs((xs) => xs.map((d) => (d.uid === uid ? { ...d, ...patch } : d))); };
  const applyPreset = (id: string) => { const pr = PRESETS.find((x) => x.id === id)!; setPreset(id); setDs(pr.ds.map((d) => ({ ...d, uid: uidSeq++ }))); };
  const download = () => {
    if (!res) return;
    const csv = csvWithCredits(["Region", "Demand over run (kt)", "Not met (kt)", "Not met (%)", "First short day", "Lowest day (% of normal)"], res.regions.map((g) => [g.name, g.demandKt, g.shortfallKt, g.shortfallPct, g.firstShortDay ?? "", g.worstDayPct]), credits);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `rare_earth_flow_simulation_${year}.csv`;
    a.click();
  };
  const sel = "rounded border border-gray-700 bg-gray-900 px-2 py-1 text-sm";
  const num = (v: number, set: (n: number) => void, min: number, max: number, step = 1) => (
    <input type="number" className={`${sel} w-20`} value={v} min={min} max={max} step={step} onChange={(e) => set(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
  );

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Supply-chain simulator: magnet rare earths</h1>
        <p className="text-xs text-gray-400">Day-by-day flows from mine to magnet to user, country by country. Change the scenario or the assumptions and it re-runs.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300">
          <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Mining and refining</b> by country: IEA Global Critical Minerals Outlook 2026 (base case; 2030-2040 horizons are IEA projections).</li>
            <li><b>Routes</b>: home supply first; the rest follows 2022-24 CEPII BACI trade shares (rare-earth compounds and metals by tonnes from mines, by value from refiners; NdFeB-grade magnets, at least US$10/kg, by tonnes). China&apos;s exports of separated oxides are kept even though China is short overall. Refinery feed not covered by IEA mine output is shown as &quot;other feed&quot; (stocks, recycling, unreported mining).</li>
            <li><b>Magnet making</b> by country is an assumption (China about 90% in 2025); later horizons assume announced plants outside China (USA, EU, Vietnam, Korea).</li>
            <li><b>Each day</b> every plant makes what its stock allows and ships in its normal shares; cross-border shipments arrive after the shipping lag; other producers ramp up their spare capacity and send it to the buyers who are short.</li>
            <li><b>Not modelled</b>: prices, demand cuts or substitution, government stockpiles, magnets inside finished goods (motors, vehicles, turbines), and the split between light and heavy rare earths (dysprosium and terbium are even more concentrated in China and Myanmar).</li>
            <li>Scenario arithmetic on recorded data and stated assumptions. It is not a forecast of events, volumes or prices.</li>
            {credits.length > 0 && <li><b>Credits</b>: {credits.join("; ")}.</li>}
          </ul>
        </details>
        <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
          <nav aria-label="Scenario library" className="space-y-3 rounded border border-gray-800 bg-gray-900/50 p-2 text-sm">
            {(["Shocks", "Structural"] as const).map((k) => (
              <div key={k}>
                <div className="px-2 py-1 text-xs uppercase tracking-wide text-gray-500">{k}</div>
                {PRESETS.filter((x) => x.kind === k).map((x) => (
                  <button key={x.id} onClick={() => applyPreset(x.id)} aria-current={preset === x.id} className={`block w-full rounded px-2 py-1.5 text-left ${preset === x.id ? "bg-gray-800 text-white" : "text-gray-300 hover:bg-gray-800/60"}`}>{x.label}</button>
                ))}
              </div>
            ))}
            {preset && <p className="px-2 text-xs text-gray-400">{PRESETS.find((x) => x.id === preset)?.note}</p>}
          </nav>

          <section className="space-y-3">
            <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">Network year
                  <select className={sel} value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y} value={y}>{y === 2025 ? "2025 (IEA base year)" : `${y} (IEA base case)`}</option>)}</select>
                </label>
                <button className="rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800" onClick={() => { setPreset(""); setDs((xs) => [...xs, { uid: uidSeq++, country: "CHN", stage: "magnet", kind: "export_cut", pct: 100 }]); }}>+ Add a disruption</button>
                <Link href="/tools/risk/simulator/montecarlo" className="ml-auto rounded border border-gray-700 px-3 py-1 text-xs text-gray-200 hover:bg-gray-800" title="Give disruptions a chance and a range, run hundreds of times">Monte Carlo →</Link>
                <Link href={`/tools/risk/simulator/brief?s=${code}`} className="rounded border border-amber-700 bg-amber-950/40 px-3 py-1 text-xs text-amber-200 hover:bg-amber-900/40">Scenario brief →</Link>
              </div>
              {ds.length === 0 && <p className="text-sm text-gray-400">No disruption: the baseline network.</p>}
              {ds.map((d) => {
                const st = d.stage === "all" ? "magnet" : d.stage;
                const buyers = nodesAt(NEXT[st] ?? "use");
                const countries = d.stage === "all" ? [...new Map((net?.nodes ?? []).filter((n) => STAGES.includes(n.stage as never)).map((n) => [n.node, n])).values()] : nodesAt(d.stage);
                return (
                  <div key={d.uid} className="mb-2 flex flex-wrap items-center gap-2 border-t border-gray-800 pt-2 text-sm">
                    <select className={sel} value={d.country} onChange={(e) => setD(d.uid, { country: e.target.value })}>
                      {(countries.some((n) => n.node === d.country) ? countries : [...countries, { node: d.country, name: names[d.country] ?? d.country }]).map((n) => <option key={n.node} value={n.node}>{n.name}</option>)}
                    </select>
                    <select className={sel} value={d.kind} onChange={(e) => setD(d.uid, { kind: e.target.value as D["kind"] })}><option value="export_cut">cuts exports</option><option value="output_cut">cuts output</option></select>
                    {num(d.pct, (v) => setD(d.uid, { pct: Math.max(1, v) }), 1, 100)}%
                    <span className="text-gray-400">at</span>
                    <select className={sel} value={d.stage} onChange={(e) => setD(d.uid, { stage: e.target.value })}>{[...STAGES, "all"].map((s) => <option key={s} value={s}>{s === "all" ? "every stage" : stageName(s)}</option>)}</select>
                    <span className="text-gray-400">from day</span>{num(d.startDay ?? 0, (v) => setD(d.uid, { startDay: v }), 0, 700)}
                    <span className="text-gray-400">for</span>
                    <select className={sel} value={d.durationDays ?? 0} onChange={(e) => setD(d.uid, { durationDays: Number(e.target.value) || null })}>{[0, 30, 60, 90, 180, 365].map((v) => <option key={v} value={v}>{v ? `${v} days` : "the whole run"}</option>)}</select>
                    <button className="ml-auto text-xs text-gray-400 hover:text-red-300" onClick={() => { setPreset(""); setDs((xs) => xs.filter((x) => x.uid !== d.uid)); }}>Remove</button>
                    {d.kind === "export_cut" && (
                      <div className="flex w-full flex-wrap items-center gap-2 text-xs text-gray-300">
                        <span className="text-gray-500">Exempt buyers:</span>
                        {buyers.filter((b) => b.node !== d.country).map((b) => (
                          <label key={b.node} className="flex items-center gap-1"><input type="checkbox" checked={(d.exempt ?? []).includes(b.node)} onChange={(e) => setD(d.uid, { exempt: e.target.checked ? [...(d.exempt ?? []), b.node] : (d.exempt ?? []).filter((x) => x !== b.node) })} />{b.name}</label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-gray-300">Assumptions (change them; they drive the result)</summary>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-300">
                  <label className="flex items-center gap-1">Run {num(p.days, (v) => setP({ ...p, days: v }), 30, 730, 30)} days</label>
                  {(["refine", "magnet", "use"] as const).map((s) => <label key={s} className="flex items-center gap-1">Stock at {stageName(s)} {num(p.stockDays[s] ?? 0, (v) => setP({ ...p, stockDays: { ...p.stockDays, [s]: v } }), 0, 365)} days</label>)}
                  <label className="flex items-center gap-1">Spare capacity elsewhere {num(p.sparePct, (v) => setP({ ...p, sparePct: v }), 0, 100)}%</label>
                  <label className="flex items-center gap-1">reached after {num(p.rampDays, (v) => setP({ ...p, rampDays: Math.max(1, v) }), 1, 730)} days</label>
                  <label className="flex items-center gap-1">Shipping {num(p.lagDays, (v) => setP({ ...p, lagDays: v }), 0, 120)} days</label>
                  <button className="rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800" onClick={() => setP(DEFAULT_PARAMS)}>Reset</button>
                </div>
              </details>
            </div>

            {!net && !error && <WorkingPanel label="Loading the network" />}
            {net && res && (
              <>
                <div className="grid gap-3 sm:grid-cols-4">
                  {[
                    { k: "Demand not met", v: `${res.totalShortfallKt} kt`, s: `${res.totalDemandKt > 0 ? fmt((100 * res.totalShortfallKt) / res.totalDemandKt) : 0}% of ${res.totalDemandKt} kt over ${res.days} days` },
                    { k: "Regions short", v: String(res.regions.filter((g) => g.shortfallKt > 0).length), s: `of ${res.regions.length}` },
                    { k: "First shortage", v: (() => { const f = res.regions.map((g) => g.firstShortDay).filter((x): x is number => x !== null); return f.length ? `day ${Math.min(...f)}` : "none"; })(), s: "when stocks run out" },
                    { k: "Spare capacity used", v: `${res.spareUsedKt} kt`, s: `exports held back ${res.withheldKt} kt` },
                  ].map((t) => (
                    <div key={t.k} className="rounded border border-gray-800 bg-gray-900/50 p-3"><div className="text-xs text-gray-400">{t.k}</div><div className="text-2xl font-semibold tabular-nums">{t.v}</div><div className="text-xs text-gray-500">{t.s}</div></div>
                  ))}
                </div>

                <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Share of normal daily demand met</span>
                    <span className="text-xs text-gray-500">({net.unit})</span>
                    <span className="ml-auto flex flex-wrap gap-2 text-xs text-gray-300">
                      {CHART_REGIONS.map((r) => (
                        <label key={r} className="flex items-center gap-1"><input type="checkbox" checked={chartRegions.includes(r)} disabled={!chartRegions.includes(r) && chartRegions.length >= 4} onChange={(e) => setChartRegions((xs) => (e.target.checked ? [...xs, r] : xs.filter((x) => x !== r)))} />{names[r] ?? r}</label>
                      ))}
                    </span>
                  </div>
                  <LineChart res={res} regions={CHART_REGIONS.filter((r) => chartRegions.includes(r))} names={names} days={res.days} />
                </div>

                <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_360px]">
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                    <div className="mb-2 flex items-center text-sm font-medium">By region<button onClick={download} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs font-normal hover:bg-gray-800">Download CSV</button></div>
                    <table className="w-full text-sm">
                      <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Region</th><th className="pl-3 text-right font-medium">Demand (kt)</th><th className="pl-3 text-right font-medium">Not met (kt)</th><th className="pl-3 text-right font-medium">Not met</th><th className="pl-3 text-right font-medium">First short</th><th className="pl-3 text-right font-medium">Lowest day</th></tr></thead>
                      <tbody>{res.regions.map((g) => (
                        <tr key={g.node} className="border-t border-gray-800"><td className="py-1">{g.name}</td><td className="whitespace-nowrap pl-3 text-right tabular-nums">{g.demandKt}</td><td className="whitespace-nowrap pl-3 text-right tabular-nums">{g.shortfallKt}</td><td className="whitespace-nowrap pl-3 text-right tabular-nums">{g.shortfallPct}%</td><td className="whitespace-nowrap pl-3 text-right tabular-nums">{g.firstShortDay !== null ? `day ${g.firstShortDay}` : "–"}</td><td className="whitespace-nowrap pl-3 text-right tabular-nums">{g.worstDayPct}%</td></tr>
                      ))}</tbody>
                    </table>
                  </div>
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3 text-sm">
                    <div className="mb-2 font-medium">What it means</div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{statements.map((s, i) => <li key={i}>{s}</li>)}</ul>
                  </div>
                </div>

                <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="mb-1 text-sm font-medium">The network, {net.year} <span className="text-xs font-normal text-gray-500">annual flows in {net.unit}; red = cut by the scenario; hover a band or a node for its source</span></div>
                  <FlowDiagram net={net} ds={ds} />
                </div>
              </>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
