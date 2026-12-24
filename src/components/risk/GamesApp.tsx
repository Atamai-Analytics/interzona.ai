"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BOUNDS, HISTORY_LIMITS, LIMITS, NAME_MAX, START, THEORY, WORDS, historyStatements, num, outcome, pct, population, populationStatements, readInputs, setStyle, twoPlayer, twoPlayerStatements, writeInputs, type History, type Inputs } from "@/lib/games";
import { LineChart } from "@/components/risk/LineChart";
import { HowItWorks } from "@/components/risk/HowItWorks";
import { Num } from "@/components/risk/Num";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

// Strategy games (/tools/games): two named players, many similar players, and the recorded history of export bans. The games run in the browser on the
// reader's own assumptions (src/lib/games.ts); only the history panel reads data (/api/strategy-history).

const box = "rounded border border-gray-800 bg-gray-900/50 p-3";
const pill = (on: boolean) => `rounded border px-2.5 py-1 text-xs ${on ? "border-sky-600 bg-sky-950/50 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`;

export function GamesApp() {
  const [x, setX] = useState<Inputs>(START);
  const [ready, setReady] = useState(false);
  const [h, setH] = useState<History | { error: string } | null>(null);
  const [mineral, setMineral] = useState<string | null>(null);
  useEffect(() => {
    setX(readInputs(new URLSearchParams(window.location.search))); setReady(true);
    fetch("/api/strategy-history").then(async (r) => { const j = await r.json(); setH(r.ok ? j : { error: j.error ?? "The history could not be loaded." }); }).catch(() => setH({ error: "The history could not be loaded." }));
  }, []);
  useEffect(() => { // keep the assumptions in the page address, so they can be shared
    if (!ready) return;
    const q = new URLSearchParams(window.location.search);
    writeInputs(q, x);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  }, [x, ready]);

  const g = useMemo(() => twoPlayer(x), [x]), p = useMemo(() => population(x), [x]), w = WORDS[x.style];
  const names = { a: x.a.trim() || START.a, b: x.b.trim() || START.b }, named = { ...x, ...names };
  const cell = (k: keyof typeof BOUNDS, label: string, share = false) => (
    <span className="inline-flex items-center gap-1"><Num label={label} width="w-14" value={x[k]} scale={share ? 100 : 1} max={BOUNDS[k][1] * (share ? 100 : 1)} onChange={(v) => { if (v >= BOUNDS[k][0]) setX({ ...x, [k]: v }); }} />{share && "%"}</span>
  );
  const time = (t: number[]) => ({ x: t, xLabel: "Time (no units)", xText: (v: number) => v.toFixed(1), xTip: (v: number) => `Time ${v.toFixed(1)}`, yText: pct, xTicks: [] });
  const hist = h && "rows" in h ? h : null, rows = hist?.rows.filter((r) => r.mineral === mineral) ?? [];

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Strategy games</h1>
        <p className="text-xs text-gray-400">When does it pay to restrict exports or bid hard, and when to give way?</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/projects" className="text-lime-300 hover:underline">Project lens</Link><Link href="/tools/explore" className="text-lime-300 hover:underline">Explore or wait</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-3 p-4">
        {!DECISION_LAB_FOR_GUESTS && <p className="text-xs text-gray-500">This page is a preview: guests do not see it.</p>}
        <HowItWorks tool="games" />
        <div className="grid gap-3 lg:grid-cols-2">
          <section className={`${box} min-w-0 space-y-3`} aria-label="Two players">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-medium">Two named players</h2>
              {([["government", "Governments"], ["firm", "Companies"]] as const).map(([s, l]) => <button key={s} aria-pressed={x.style === s} onClick={() => setX(setStyle(x, s))} className={pill(x.style === s)}>{l}</button>)}</div>
            <div className="rounded border border-amber-900/70 bg-amber-950/20 p-3 text-xs text-amber-100">
              <div className="mb-2 flex flex-wrap items-center gap-3"><span className="font-medium">Your assumptions</span><button onClick={() => setX(START)} className="rounded border border-amber-900 px-2 py-0.5 hover:bg-amber-950/50">Reset all</button><span className="text-amber-200/70">Placeholders with no source.</span></div>
              <table className="w-full"><tbody>
                <tr><th className="text-left font-normal">Name</th>{(["a", "b"] as const).map((k) => <td key={k} className="py-1 text-right"><input aria-label={k === "a" ? "Name of the first player" : "Name of the second player"} value={x[k]} maxLength={NAME_MAX} onChange={(e) => setX({ ...x, [k]: e.target.value })} className="w-20 rounded border border-gray-700 bg-gray-900 px-1 py-0.5 text-right sm:w-32" /></td>)}</tr>
                <tr><th className="text-left font-normal">Value of the prize</th><td className="py-1 text-right">{cell("v1", `Prize for ${names.a}`)}</td><td className="text-right">{cell("v2", `Prize for ${names.b}`)}</td></tr>
                <tr><th className="text-left font-normal">Cost of a conflict</th><td className="py-1 text-right">{cell("c1", `Conflict cost for ${names.a}`)}</td><td className="text-right">{cell("c2", `Conflict cost for ${names.b}`)}</td></tr>
                <tr><th className="text-left font-normal">Starting chance of {w.ing}</th><td className="py-1 text-right">{cell("x0", `Starting chance for ${names.a}`, true)}</td><td className="text-right">{cell("y0", `Starting chance for ${names.b}`, true)}</td></tr>
              </tbody></table>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{twoPlayerStatements(named).map((s) => <li key={s}>{s}</li>)}</ul>
            <div className="overflow-x-auto"><table className="w-full text-xs"><caption className="pb-1 text-left text-gray-400">Result for {names.a} / {names.b}. Stable outcomes are marked.</caption>
              <thead><tr className="text-gray-300"><th /><th className="p-1.5 font-medium">{names.b}: {w.hawk.toLowerCase()}</th><th className="p-1.5 font-medium">{names.b}: {w.dove.toLowerCase()}</th></tr></thead>
              <tbody>{[0, 1].map((i) => <tr key={i}><th className="p-1.5 text-left font-medium text-gray-300">{names.a}: {(i ? w.dove : w.hawk).toLowerCase()}</th>{[0, 1].map((j) => {
                const on = g.pure.some((e) => e.x === 1 - i && e.y === 1 - j);
                return <td key={j} className={`border p-2 text-center ${on ? "border-sky-600 bg-sky-950/50" : "border-gray-800"}`}><div className="text-base font-semibold tabular-nums">{num(g.pay.a[i][j])} / {num(g.pay.b[i][j])}</div><div className="h-4 text-sky-200">{on && "stable"}</div></td>;
              })}</tr>)}</tbody></table></div>
            <div className="text-xs text-gray-300"><div className="mb-1 text-gray-400">All stable outcomes and balancing points</div><ul className="space-y-0.5">{g.eq.map((e) => <li key={`${e.x}-${e.y}`}>{e.kind === "pure" ? outcome(e, named) : `Balancing point (unstable): ${names.a} ${pct(e.x)}, ${names.b} ${pct(e.y)} chance of ${w.ing}`}</li>)}</ul></div>
            <h3 className="text-xs text-gray-400">Chance of {w.ing}, from your starting points</h3>
            <LineChart {...time(g.path.t)} label={`Chance of ${w.ing} over time for each player`} series={[{ name: names.a, y: g.path.y[0] }, { name: names.b, y: g.path.y[1] }]} />
          </section>

          <section className={`${box} min-w-0 space-y-3`} aria-label="Many similar players">
            <h2 className="text-sm font-medium">Many similar players</h2>
            <p className="text-xs text-gray-400">For example, junior explorers competing for the same ground: each can fight hard for it or give way.</p>
            <div className="flex flex-wrap gap-x-6 gap-y-2 rounded border border-amber-900/70 bg-amber-950/20 p-3 text-xs text-amber-100">
              <label className="flex items-center gap-2">Value of the prize {cell("v", "Prize, many players")}</label><label className="flex items-center gap-2">Cost of a conflict {cell("c", "Conflict cost, many players")}</label><label className="flex items-center gap-2">Share fighting hard at the start {cell("h0", "Starting share", true)}</label>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{populationStatements(x).map((s) => <li key={s}>{s}</li>)}</ul>
            <LineChart {...time(p.path.t)} label="Share of players fighting hard over time" series={[{ name: "Share fighting hard", y: p.path.y[0] }]} level={p.target === null ? undefined : { at: p.target, text: `settles at ${pct(p.target)}` }} />
          </section>
        </div>

        <section className={`${box} space-y-3`} aria-label="Recorded export bans">
          <div className="flex flex-wrap items-center gap-3"><h2 className="text-sm font-medium">What governments have done: export bans and quotas on record</h2>
            {hist && <select aria-label="Mineral" value={mineral ?? ""} onChange={(e) => setMineral(e.target.value || null)} className="rounded border border-gray-700 bg-gray-900 px-2 py-1 text-xs"><option value="">All minerals</option>{hist.minerals.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>}</div>
          {!h && <p className="text-xs text-gray-400">Loading…</p>}
          {h && "error" in h && <p className="text-xs text-red-300">{h.error}</p>}
          {hist && rows.length > 0 && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="min-w-0"><LineChart x={rows.map((r) => r.year)} label="Recorded export bans and quotas by year" xLabel={`Year. The data ends in ${hist.to}.`} xText={String} xTip={(v) => String(v)} yText={(v) => (Number.isInteger(v) ? String(v) : "")} xTicks={rows.map((r) => r.year).filter((v) => (hist.to - v) % 5 === 0)}
                series={[{ name: "All bans and quotas", y: rows.map((r) => r.hard) }, { name: "Leaving out scrap and waste", y: rows.map((r) => r.ores) }]} />
                <p className="text-xs text-gray-400">{mineral ? "Number of countries" : "Number of country-mineral pairs"} with an export ban or quota recorded in the year.</p>
                <details className="mt-1 text-xs text-gray-300"><summary className="cursor-pointer">Table</summary>
                  <table className="mt-1 w-full max-w-md"><thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Year</th><th className="text-right font-medium">Bans, no scrap</th><th className="text-right font-medium">All bans</th><th className="text-right font-medium">Any measure</th></tr></thead>
                    <tbody>{rows.map((r) => <tr key={r.year} className="border-t border-gray-800"><td className="py-0.5">{r.year}</td>{[r.ores, r.hard, r.any].map((v, i) => <td key={i} className="text-right tabular-nums">{v}</td>)}</tr>)}</tbody></table></details></div>
              <div className="min-w-0 space-y-2 text-xs text-gray-300"><ul className="list-disc space-y-1 pl-5">{[...historyStatements(hist, mineral), ...HISTORY_LIMITS].map((s) => <li key={s}>{s}</li>)}</ul><p className="break-words text-gray-400">Source, covering {hist.countries} countries with at least one measure: {hist.credit}</p></div>
            </div>
          )}
        </section>
        <div className={`${box} text-xs text-gray-300`}><ul className="list-disc space-y-1 pl-5">{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul><p className="mt-2 text-gray-400">Theory: {THEORY.join(" ")}</p></div>
      </main>
    </div>
  );
}
