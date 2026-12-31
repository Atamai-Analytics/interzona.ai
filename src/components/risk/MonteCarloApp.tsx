"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PARAMS, stageName, type FlowNetwork } from "@/lib/flowsim";
import { normalizeConfig, drawAll, runOne, summarize, encodeMc, decodeMc, DEFAULT_UNC, MAX_RUNS, MC_PRESETS, type McEvent, type McSummary, type McUncertainty, type Range } from "@/lib/flowmc";
import { csvWithCredits } from "@/lib/csv";

// Monte Carlo on the supply-chain simulator (/tools/risk/simulator/montecarlo): the user gives each disruption a chance of happening and ranges for
// its size, start and length, plus ranges for the model's own assumptions (stocks, spare capacity, ramp-up, shipping). The page runs the daily flow
// model (src/lib/flowsim.ts) hundreds of times with draws from those ranges (src/lib/flowmc.ts, the same code as the chat's flow_monte_carlo tool),
// in chunks so the page stays responsive, and shows the spread of outcomes and what drives it. The odds are the user's assumptions, not data.

const YEARS = [2025, 2030, 2035, 2040];
const STAGES = ["mine", "refine", "magnet"] as const;
// Single-series charts: one hue (dataviz reference blue, dark-surface step). Diverging bars: blue (less unmet) vs red (more unmet).
const BAR = "#338ced";
const MORE = "#eb6263";
const LESS = "#338ced";
const CHUNK = 25;

let uidSeq = 1;
type E = McEvent & { uid: number };
const withUid = (es: McEvent[]): E[] => es.map((e) => ({ ...e, exempt: [...(e.exempt ?? [])], uid: uidSeq++ }));

function Histogram({ s }: { s: McSummary }) {
  const W = 560, H = 200, L = 40, R = 8, T = 10, B = 34;
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...s.histogram.map((b) => b.count));
  const bw = (W - L - R) / s.histogram.length;
  const y = (c: number) => T + (H - T - B) * (1 - c / max);
  const top = s.histogram[s.histogram.length - 1].to;
  const x = (v: number) => L + ((W - L - R) * v) / top;
  const yt = [0, 0.5, 1].map((f) => Math.round(f * max));
  const marks = [{ v: s.shortfallPct.p50, label: "median of all runs" }, { v: s.shortfallPct.p95, label: "1-in-20 of all runs" }];
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Number of runs by share of world demand not met" onMouseLeave={() => setHover(null)}>
        {yt.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#374151" strokeWidth={0.5} /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#9ca3af">{t}</text></g>)}
        {s.histogram.map((b, i) => {
          const h = H - B - y(b.count);
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              {b.count > 0 && <path d={`M${L + i * bw + 1},${H - B}v${-Math.max(0, h - 3)}q0,-3 3,-3h${bw - 8}q3,0 3,3v${Math.max(0, h - 3)}z`} fill={BAR} opacity={hover === null || hover === i ? 1 : 0.5} />}
            </g>
          );
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => <text key={f} x={x(f * top)} y={H - B + 13} textAnchor="middle" fontSize={10} fill="#9ca3af">{(f * top).toFixed(top >= 4 ? 0 : 1)}%</text>)}
        <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={10} fill="#9ca3af">world demand not met over the run</text>
        {marks.filter((m) => m.v > 0).map((m, i) => (
          <g key={m.label}><line x1={x(m.v)} x2={x(m.v)} y1={T} y2={H - B} stroke="#d1d5db" strokeWidth={1} strokeDasharray="3 3" /><text x={x(m.v) > W - 150 ? x(m.v) - 4 : x(m.v) + 4} textAnchor={x(m.v) > W - 150 ? "end" : "start"} y={T + 10 + i * 12} fontSize={10} fill="#d1d5db">{m.label} {m.v}%</text></g>
        ))}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-1 rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs" style={{ left: `${Math.min(70, (100 * (L + hover * bw)) / W + 3)}%` }}>
          <div className="text-gray-400">{s.histogram[hover].from}–{s.histogram[hover].to}% not met</div>
          <div><span className="tabular-nums">{s.histogram[hover].count}</span> runs ({((100 * s.histogram[hover].count) / s.runs).toFixed(1)}% of all runs)</div>
        </div>
      )}
    </div>
  );
}

/** Tornado: swing in world demand unmet between the top and bottom third of each input's draws. */
function Tornado({ s }: { s: McSummary }) {
  const rows = [...s.sensitivity].sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing));
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, rowH = 26, L = 230, R = 50, T = 6;
  const H = T + rows.length * rowH + 22;
  const m = Math.max(0.1, ...rows.map((r) => Math.abs(r.swing)));
  const mid = L + (W - L - R) / 2;
  const sx = (v: number) => ((W - L - R) / 2) * (v / m);
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="What drives the result: change in demand unmet from the bottom to the top third of each input" onMouseLeave={() => setHover(null)}>
        <line x1={mid} x2={mid} y1={T} y2={H - 20} stroke="#6b7280" strokeWidth={1} />
        {rows.map((r, i) => {
          const yy = T + i * rowH;
          const w = Math.abs(sx(r.swing));
          return (
            <g key={r.input} onMouseEnter={() => setHover(i)}>
              <rect x={0} y={yy} width={W} height={rowH} fill="transparent" />
              <text x={L - 8} y={yy + rowH / 2 + 3} textAnchor="end" fontSize={11} fill="#d1d5db">{r.label.length > 36 ? r.label.slice(0, 35) + "…" : r.label}</text>
              {w > 0.5 && <rect x={r.swing >= 0 ? mid + 1 : mid - w - 1} y={yy + 6} width={w} height={rowH - 12} rx={3} fill={r.swing >= 0 ? MORE : LESS} opacity={hover === null || hover === i ? 1 : 0.5} />}
              <text x={r.swing >= 0 ? mid + w + 5 : mid - w - 5} y={yy + rowH / 2 + 3} textAnchor={r.swing >= 0 ? "start" : "end"} fontSize={10} fill="#9ca3af">{r.swing > 0 ? "+" : ""}{r.swing}</text>
            </g>
          );
        })}
        <text x={mid - 6} y={H - 6} textAnchor="end" fontSize={10} fill="#9ca3af">← less demand unmet</text>
        <text x={mid + 6} y={H - 6} fontSize={10} fill="#9ca3af">more demand unmet →</text>
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute right-2 top-1 max-w-xs rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs">
          <div className="font-medium">{rows[hover].label}</div>
          <div className="text-gray-400">Drawn: {rows[hover].note}</div>
          <div>Top third of draws vs bottom third: <span className="tabular-nums">{rows[hover].swing > 0 ? "+" : ""}{rows[hover].swing}</span> points of world demand unmet</div>
          <div>Rank correlation: <span className="tabular-nums">{rows[hover].rho}</span></div>
        </div>
      )}
      <div className="mt-1 flex gap-4 text-xs text-gray-300">
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: MORE }} />more of this input, more demand unmet</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: LESS }} />more of this input, less demand unmet</span>
      </div>
    </div>
  );
}

export function MonteCarloApp() {
  const [year, setYear] = useState(2025);
  const [net, setNet] = useState<FlowNetwork | null>(null);
  const [credits, setCredits] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState(MC_PRESETS[0].id);
  const [events, setEvents] = useState<E[]>(() => withUid(MC_PRESETS[0].events));
  const [unc, setUnc] = useState<McUncertainty>(DEFAULT_UNC);
  const [days, setDays] = useState(DEFAULT_PARAMS.days);
  const [runs, setRuns] = useState(500);
  const [seed, setSeed] = useState(1);
  const [progress, setProgress] = useState<number | null>(null);
  const [summary, setSummary] = useState<McSummary | null>(null);
  const [stale, setStale] = useState(false);
  const job = useRef(0);
  const [ready, setReady] = useState(false);

  // a shared link (?c=...) restores the whole set-up; the address bar follows every change
  useEffect(() => {
    const c = decodeMc(new URLSearchParams(window.location.search).get("c"));
    if (c) { setYear(c.year); setRuns(c.runs); setSeed(c.seed); setDays(c.days); setEvents(withUid(c.events)); setUnc(c.unc); setPreset(""); }
    setReady(true);
  }, []);
  const code = useMemo(() => encodeMc({ year, runs, seed, days, events, unc }), [year, runs, seed, days, events, unc]);
  useEffect(() => { if (ready) window.history.replaceState(null, "", `?c=${code}`); }, [code, ready]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setNet(null);
    fetch(`/api/risk/flow?year=${year}`)
      .then((r) => r.json())
      .then((j) => { if (cancelled) return; if (j.error) setError(j.error); else { setNet(j.network); setCredits(j.credits ?? []); } })
      .catch(() => !cancelled && setError("Could not load the flow network. Please reload the page."));
    return () => { cancelled = true; };
  }, [year, ready]);

  const names = useMemo(() => Object.fromEntries((net?.nodes ?? []).map((n) => [n.node, n.name])), [net]);
  const nodesAt = (stage: string) => (net?.nodes ?? []).filter((n) => n.stage === stage);
  const cfg = useMemo(() => normalizeConfig({ runs, seed, days, events, unc }), [runs, seed, days, events, unc]);

  // any change to the inputs marks the last result as out of date (it stays on screen, greyed, until the next run)
  useEffect(() => { setStale(true); }, [cfg, net]);

  const run = () => {
    if (!net) return;
    const id = ++job.current;
    const draws = drawAll(cfg);
    const outs: ReturnType<typeof runOne>[] = [];
    setProgress(0);
    const step = () => {
      if (id !== job.current) return;
      const end = Math.min(draws.length, outs.length + CHUNK);
      for (let i = outs.length; i < end; i++) outs.push(runOne(net, cfg, draws[i]));
      setProgress(outs.length / draws.length);
      if (outs.length < draws.length) setTimeout(step, 0);
      else { setSummary(summarize(net, cfg, draws, outs)); setStale(false); setProgress(null); }
    };
    setTimeout(step, 0);
  };
  const stop = () => { job.current++; setProgress(null); };
  // first run once the network is in
  const first = useRef(true);
  useEffect(() => { if (net && first.current) { first.current = false; run(); } }); // eslint-disable-line react-hooks/exhaustive-deps

  const setE = (uid: number, patch: Partial<E>) => { setPreset(""); setEvents((xs) => xs.map((e) => (e.uid === uid ? { ...e, ...patch } : e))); };
  const applyPreset = (id: string) => { const pr = MC_PRESETS.find((x) => x.id === id)!; setPreset(id); setEvents(withUid(pr.events)); };
  const download = () => {
    if (!summary) return;
    const rows: (string | number)[][] = [
      ...summary.regions.map((g) => ["Region", g.name, g.pShort, g.p50, g.p95, g.mean]),
      ...summary.sensitivity.map((x) => ["Driver", x.label, "", "", "", "", x.rho, x.swing]),
    ];
    const csv = csvWithCredits(["Type", "Name", "Runs short (%)", "Median not met (%)", "1-in-20 not met (%)", "Mean not met (%)", "Rank correlation", "Swing (points)"], rows, [...credits, `Monte Carlo: ${summary.runs} runs, seed ${summary.seed}; event probabilities are user assumptions`]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `rare_earth_monte_carlo_${year}.csv`;
    a.click();
  };

  const sel = "rounded border border-gray-700 bg-gray-900 px-2 py-1 text-sm";
  const num = (v: number, set: (n: number) => void, min: number, max: number, step = 1, w = "w-16") => (
    <input type="number" className={`${sel} ${w}`} value={v} min={min} max={max} step={step} onChange={(e) => set(Math.max(min, Math.min(max, Number(e.target.value) || 0)))} />
  );
  const range = (r: Range, set: (r: Range) => void, min: number, max: number, step = 1) => (
    <span className="inline-flex items-center gap-1">{num(r[0], (v) => set([v, Math.max(v, r[1])]), min, max, step)}<span className="text-gray-500">to</span>{num(r[1], (v) => set([Math.min(v, r[0]), v]), min, max, step)}</span>
  );
  const s = summary;

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk/simulator" className="text-sm text-gray-400 hover:text-gray-200">← Simulator</Link>
        <h1 className="text-lg font-semibold">Monte Carlo: magnet rare-earth supply</h1>
        <p className="text-xs text-gray-400">Give each disruption a chance and a range; the simulator runs hundreds of times and shows the spread of outcomes and what drives it.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300">
          <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Each run</b> is one pass of the day-by-day <Link href="/tools/risk/simulator" className="text-emerald-300 hover:underline">supply-chain simulator</Link> on the same network. Before it, every event is switched on with its assumed chance, and its size, start day and length are drawn evenly from the ranges you set; stocks (as a multiple of the base days), spare capacity, ramp-up time and shipping time are drawn the same way.</li>
            <li><b>The 1-in-20 bad case</b> is the 95th percentile of world demand not met across runs; &quot;runs short&quot; counts runs with more than 0.05% of demand unmet.</li>
            <li><b>What drives the result</b>: each input&apos;s draws are split into thirds; the bar is the mean demand unmet in the top third minus the bottom third (an event&apos;s input is its size: whether it happened × cut × share of the run it lasted). The hover also shows the Spearman rank correlation.</li>
            <li><b>Events are drawn independently</b>. In reality a China magnet ban and an oxide squeeze are likely to come together; to model that, add one event that cuts every stage.</li>
            <li><b>Same seed, same answer</b>: change the seed to check that the result does not depend on the particular draws (with 500 runs the 1-in-20 case usually moves by a few tenths of a point).</li>
            <li>Everything the simulator leaves out is left out here too: prices, demand cuts or substitution, government stockpiles, magnets inside finished goods, and light vs heavy rare earths.</li>
            {credits.length > 0 && <li><b>Credits</b>: {credits.join("; ")}.</li>}
          </ul>
        </details>
        <p className="rounded border border-amber-800 bg-amber-950/30 px-3 py-2 text-xs text-amber-100">The chances you set are assumptions, not measured odds: nobody can measure the probability of an export ban. Results show what follows from those assumptions and the recorded network. They are not a forecast of events, volumes or prices.</p>
        <div className="grid gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
          <nav aria-label="Starting points" className="space-y-1 rounded border border-gray-800 bg-gray-900/50 p-2 text-sm">
            <div className="px-2 py-1 text-xs uppercase tracking-wide text-gray-500">Starting points</div>
            {MC_PRESETS.map((x) => (
              <button key={x.id} onClick={() => applyPreset(x.id)} aria-current={preset === x.id} className={`block w-full rounded px-2 py-1.5 text-left ${preset === x.id ? "bg-gray-800 text-white" : "text-gray-300 hover:bg-gray-800/60"}`}>{x.label}</button>
            ))}
            {preset && <p className="px-2 pt-1 text-xs text-gray-400">{MC_PRESETS.find((x) => x.id === preset)?.note}</p>}
          </nav>

          <section className="space-y-3">
            <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
              <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">Network year
                  <select className={sel} value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y} value={y}>{y === 2025 ? "2025 (IEA base year)" : `${y} (IEA base case)`}</option>)}</select>
                </label>
                <button className="rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800 disabled:opacity-40" disabled={events.length >= 8} onClick={() => { setPreset(""); setEvents((xs) => [...xs, { uid: uidSeq++, id: `e${uidSeq}`, country: "CHN", stage: "magnet", kind: "export_cut", exempt: [], probability: 0.2, pct: [50, 100], duration: [30, 180], start: [0, 90] }]); }}>+ Add an event</button>
              </div>
              {events.length === 0 && <p className="text-sm text-gray-400">No events: only the assumptions vary (the baseline network never runs short on its own).</p>}
              {events.map((e) => {
                const countries = e.stage === "all" ? [...new Map((net?.nodes ?? []).filter((n) => STAGES.includes(n.stage as never)).map((n) => [n.node, n])).values()] : nodesAt(e.stage);
                return (
                  <div key={e.uid} className="mb-2 flex flex-wrap items-center gap-2 border-t border-gray-800 pt-2 text-sm">
                    <select className={sel} value={e.country} onChange={(ev) => setE(e.uid, { country: ev.target.value })}>
                      {(countries.some((n) => n.node === e.country) ? countries : [...countries, { node: e.country, name: names[e.country] ?? e.country }]).map((n) => <option key={n.node} value={n.node}>{n.name}</option>)}
                    </select>
                    <select className={sel} value={e.kind} onChange={(ev) => setE(e.uid, { kind: ev.target.value as E["kind"] })}><option value="export_cut">cuts exports</option><option value="output_cut">cuts output</option></select>
                    <span className="text-gray-400">at</span>
                    <select className={sel} value={e.stage} onChange={(ev) => setE(e.uid, { stage: ev.target.value })}>{[...STAGES, "all"].map((x) => <option key={x} value={x}>{x === "all" ? "every stage" : stageName(x)}</option>)}</select>
                    <span className="text-gray-400">chance</span>{num(Math.round(e.probability * 100), (v) => setE(e.uid, { probability: v / 100 }), 0, 100)}%
                    <button className="ml-auto text-xs text-gray-400 hover:text-red-300" onClick={() => { setPreset(""); setEvents((xs) => xs.filter((x) => x.uid !== e.uid)); }}>Remove</button>
                    <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-300">
                      <span className="flex items-center gap-1">cut {range(e.pct, (r) => setE(e.uid, { pct: r }), 1, 100)}%</span>
                      <span className="flex items-center gap-1">starts day {range(e.start, (r) => setE(e.uid, { start: r }), 0, days - 1)}</span>
                      <span className="flex items-center gap-1">lasts {range(e.duration, (r) => setE(e.uid, { duration: r }), 1, 730)} days</span>
                    </div>
                  </div>
                );
              })}
              <details className="mt-2 text-sm" open>
                <summary className="cursor-pointer text-gray-300">Uncertain assumptions (each run draws a value from each range)</summary>
                <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-gray-300">
                  <span className="flex items-center gap-1">Stocks {range(unc.stockFactor, (r) => setUnc({ ...unc, stockFactor: r }), 0, 5, 0.1)}× base ({Object.entries(DEFAULT_PARAMS.stockDays).map(([k, v]) => `${v} d at ${stageName(k)}`).join(", ")})</span>
                  <span className="flex items-center gap-1">Spare capacity {range(unc.sparePct, (r) => setUnc({ ...unc, sparePct: r }), 0, 100)}%</span>
                  <span className="flex items-center gap-1">Ramp-up {range(unc.rampDays, (r) => setUnc({ ...unc, rampDays: r }), 1, 730)} days</span>
                  <span className="flex items-center gap-1">Shipping {range(unc.lagDays, (r) => setUnc({ ...unc, lagDays: r }), 0, 120)} days</span>
                  <button className="rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800" onClick={() => setUnc(DEFAULT_UNC)}>Reset</button>
                </div>
              </details>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-gray-800 pt-3 text-xs text-gray-300">
                <label className="flex items-center gap-1">Run length {num(days, setDays, 30, 730, 30)} days</label>
                <label className="flex items-center gap-1">Runs <select className={sel} value={runs} onChange={(e) => setRuns(Number(e.target.value))}>{[200, 500, 1000, MAX_RUNS].map((v) => <option key={v} value={v}>{v}</option>)}</select></label>
                <label className="flex items-center gap-1">Seed {num(seed, setSeed, 1, 999999, 1, "w-20")}</label>
                {progress === null
                  ? <button onClick={run} disabled={!net} className="ml-auto rounded border border-emerald-700 bg-emerald-950/40 px-3 py-1 text-sm text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-40">Run {cfg.runs} simulations</button>
                  : <span className="ml-auto flex items-center gap-2"><span className="h-1.5 w-40 overflow-hidden rounded bg-gray-800"><span className="block h-full bg-emerald-500" style={{ width: `${Math.round(100 * progress)}%` }} /></span><span className="tabular-nums">{Math.round(100 * progress)}%</span><button onClick={stop} className="rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800">Stop</button></span>}
              </div>
            </div>

            {!net && !error && <WorkingPanel label="Loading the network" />}
            {progress !== null && <WorkingPanel label={`Running the simulations: ${Math.round(100 * progress)}%`} />}
            {s && (
              <div className={`space-y-3 ${stale && progress === null ? "opacity-60" : ""}`}>
                {stale && progress === null && <p className="text-xs text-amber-200">Inputs changed since this result. Press Run to update it.</p>}
                <div className="grid gap-3 sm:grid-cols-4">
                  {[
                    { k: "Chance of any shortfall", v: `${s.pAny}%`, sub: `of ${s.runs} runs, given these assumptions` },
                    { k: "Median run", v: `${s.shortfallPct.p50}%`, sub: "of world demand not met" },
                    { k: "1-in-20 bad case", v: `${s.shortfallPct.p95}%`, sub: `${s.shortfallKt.p95} kt not met, or more` },
                    { k: "Days below 99% (1 in 20)", v: String(s.shortDays.p95), sub: `median ${s.shortDays.p50}; worst run ${s.shortDays.max}` },
                  ].map((t) => (
                    <div key={t.k} className="rounded border border-gray-800 bg-gray-900/50 p-3"><div className="text-xs text-gray-400">{t.k}</div><div className="text-2xl font-semibold tabular-nums">{t.v}</div><div className="text-xs text-gray-500">{t.sub}</div></div>
                  ))}
                </div>

                <div className="grid gap-3 xl:grid-cols-2">
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                    <div className="mb-1 text-sm font-medium">Spread of outcomes <span className="text-xs font-normal text-gray-500">runs that fell short, by share of world demand not met</span></div>
                    <p className="mb-1 text-xs text-gray-400"><span className="tabular-nums">{s.zeroRuns}</span> of {s.runs} runs ({((100 * s.zeroRuns) / s.runs).toFixed(1)}%) left no demand unmet and are not shown.</p>
                    {s.zeroRuns < s.runs ? <Histogram s={s} /> : <p className="py-6 text-center text-sm text-gray-400">No run fell short.</p>}
                  </div>
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                    <div className="mb-1 text-sm font-medium">What drives the result <span className="text-xs font-normal text-gray-500">points of demand unmet, top third of draws vs bottom third</span></div>
                    <Tornado s={s} />
                  </div>
                </div>

                <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                    <div className="mb-2 flex items-center text-sm font-medium">By region<button onClick={download} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs font-normal hover:bg-gray-800">Download CSV</button></div>
                    <table className="w-full text-sm">
                      <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Region</th><th className="pl-3 text-right font-medium">Runs short</th><th className="pl-3 text-right font-medium">Median not met</th><th className="pl-3 text-right font-medium">1-in-20 not met</th><th className="pl-3 text-right font-medium">Mean not met</th></tr></thead>
                      <tbody>{s.regions.map((g) => (
                        <tr key={g.node} className="border-t border-gray-800"><td className="py-1">{g.name}</td><td className="pl-3 text-right tabular-nums">{g.pShort}%</td><td className="pl-3 text-right tabular-nums">{g.p50}%</td><td className="pl-3 text-right tabular-nums">{g.p95}%</td><td className="pl-3 text-right tabular-nums">{g.mean}%</td></tr>
                      ))}</tbody>
                    </table>
                    {s.events.length > 0 && (
                      <table className="mt-3 w-full text-sm">
                        <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Event</th><th className="pl-3 text-right font-medium">Assumed chance</th><th className="pl-3 text-right font-medium">Happened in</th><th className="pl-3 text-right font-medium">Mean not met if it did</th><th className="pl-3 text-right font-medium">if not</th></tr></thead>
                        <tbody>{s.events.map((e) => (
                          <tr key={e.id} className="border-t border-gray-800"><td className="py-1">{e.label}</td><td className="pl-3 text-right tabular-nums">{Math.round(e.probability * 100)}%</td><td className="pl-3 text-right tabular-nums">{e.occurredShare}%</td><td className="pl-3 text-right tabular-nums">{e.meanIfOn}%</td><td className="pl-3 text-right tabular-nums">{e.meanIfOff}%</td></tr>
                        ))}</tbody>
                      </table>
                    )}
                  </div>
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3 text-sm">
                    <div className="mb-2 font-medium">What it means</div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{s.statements.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
