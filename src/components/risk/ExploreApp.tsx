"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BOUNDS, CHOICE, LIMITS, N_MAX, START, choices, pct, portfolio, portfolioStatements, readInputs, targetStatements, usdm, writeInputs, type Choice, type Inputs } from "@/lib/explore";
import { LineChart } from "@/components/risk/LineChart";
import { HowItWorks } from "@/components/risk/HowItWorks";
import { Num } from "@/components/risk/Num";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

// Explore or wait (/tools/explore): one exploration target (drill now, survey first or walk away) and a set of similar targets (the risk that all fail).
// Everything is computed in the browser from the reader's own assumptions (src/lib/explore.ts); no data is loaded.

const box = "rounded border border-gray-800 bg-gray-900/50 p-3";

export function ExploreApp() {
  const [x, setX] = useState<Inputs>(START);
  const [ready, setReady] = useState(false);
  useEffect(() => { setX(readInputs(new URLSearchParams(window.location.search))); setReady(true); }, []);
  useEffect(() => { // keep the assumptions in the page address, so they can be shared
    if (!ready) return;
    const q = new URLSearchParams(window.location.search);
    writeInputs(q, x);
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`);
  }, [x, ready]);

  const c = useMemo(() => choices(x), [x]), f = useMemo(() => portfolio(x), [x]);
  const field = (k: keyof typeof BOUNDS, text: string, kind: "%" | "US$m" | "") => (
    <label className="flex items-center justify-between gap-2"><span>{text}</span><span className="flex shrink-0 items-center gap-1">{kind === "US$m" && "US$"}
      <Num label={text} width="w-16" value={x[k]} scale={kind === "%" ? 100 : 1} max={BOUNDS[k][1] * (kind === "%" ? 100 : 1)} onChange={(v) => { const w = k === "n" ? Math.round(v) : v; if (w >= BOUNDS[k][0]) setX({ ...x, [k]: w }); }} />
      <span className="w-3">{kind === "%" ? "%" : kind === "US$m" ? "m" : ""}</span></span></label>
  );

  // Average result against the chance of a discovery, wide enough to show where the choice changes.
  const top = Math.min(1, Math.max(0.05, 2.5 * x.p, x.v > 0 ? (5 * x.d) / x.v : 1)), xs = Array.from({ length: 101 }, (_, i) => (i * top) / 100);
  const byP = xs.map((p) => choices({ ...x, p })), nTop = Math.min(N_MAX, Math.max(20, 2 * x.n, Math.ceil(((f.need ?? 0) * 1.15) / 10) * 10)), ns = Array.from({ length: nTop + 1 }, (_, i) => i);
  const results: { key: Choice; value: number }[] = [{ key: "survey", value: c.survey }, { key: "drill", value: c.drill }, { key: "walk", value: 0 }];
  const rows = [1, 2, 5, 10, 20, 50, 100, 200];

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Explore or wait</h1>
        <p className="text-xs text-gray-400">Is a survey worth its cost before you drill, and how likely is it that every target fails?</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/projects" className="text-lime-300 hover:underline">Project lens</Link><Link href="/tools/games" className="text-lime-300 hover:underline">Strategy games</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-3 p-4">
        {!DECISION_LAB_FOR_GUESTS && <p className="text-xs text-gray-500">This page is a preview: guests do not see it.</p>}
        <HowItWorks tool="explore" />
        <div className="rounded border border-amber-900/70 bg-amber-950/20 p-3 text-xs text-amber-100">
          <div className="mb-2 flex items-center gap-3"><span className="text-sm font-medium">Your assumptions</span><button onClick={() => setX(START)} className="rounded border border-amber-900 px-2 py-0.5 hover:bg-amber-950/50">Reset</button><span className="text-amber-200/70">Starting values are placeholders with no source.</span></div>
          <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-2">{field("p", "Chance the target is a discovery", "%")}{field("v", "Value of a discovery, before drilling", "US$m")}{field("d", "Cost to drill one target", "US$m")}</div>
            <div className="space-y-2">{field("k", "Cost of the survey", "US$m")}{field("sens", "Survey flags a real discovery", "%")}{field("fpr", "Survey flags a barren target", "%")}</div>
            <div className="space-y-2">{field("n", `Number of similar targets (1 to ${N_MAX})`, "")}{field("rho", "Link between targets (0 to 0.95)", "")}{field("risk", "Acceptable risk that all fail", "%")}</div>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <section className={`${box} min-w-0 space-y-3`} aria-label="One target">
            <h2 className="text-sm font-medium">One target</h2>
            <div className="grid grid-cols-3 gap-2">{results.map((r) => (
              <div key={r.key} className={`rounded border p-2 ${r.key === c.best ? "border-sky-600 bg-sky-950/50" : "border-gray-800"}`}>
                <div className="text-xs text-gray-300">{CHOICE[r.key]}{r.key === c.best && <span className="text-sky-200"> · best</span>}</div>
                <div className="mt-0.5 text-lg font-semibold">{usdm(r.value)}</div>
              </div>))}</div>
            <p className="text-xs text-gray-400">Average result per target after drilling and survey costs.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{targetStatements(x).map((s) => <li key={s}>{s}</li>)}</ul>
            <LineChart x={xs} label="Average result against the chance of a discovery, with and without a survey" xLabel="Chance of a discovery" xText={(v) => pct(v)} yText={usdm} xTicks={[0, 0.25, 0.5, 0.75, 1].map((t) => t * top)}
              series={[{ name: "Survey first", y: byP.map((r) => r.survey) }, { name: "No survey (drill or walk away)", y: byP.map((r) => Math.max(0, r.drill)) }]} mark={{ at: x.p, text: `yours: ${pct(x.p)}` }} />
          </section>

          <section className={`${box} min-w-0 space-y-3`} aria-label="A set of targets">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-medium">A set of similar targets</h2>
              {([[false, "Drill them all"], [true, "Drill only those that pass the survey"]] as const).map(([v, l]) => <button key={l} aria-pressed={x.passed === v} onClick={() => setX({ ...x, passed: v })} className={`rounded border px-2.5 py-1 text-xs ${x.passed === v ? "border-sky-600 bg-sky-950/50 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{l}</button>)}</div>
            <div className="grid grid-cols-3 gap-2">{[["Chance all fail", pct(f.fail)], ["Chance each succeeds", pct(f.chance)], ["Average result", usdm(f.mean)]].map(([l, v]) => <div key={l} className="rounded border border-gray-800 p-2"><div className="text-xs text-gray-300">{l}</div><div className="mt-0.5 text-lg font-semibold">{v}</div></div>)}</div>
            <p className="text-xs text-gray-400">For {x.n} drilled {x.n === 1 ? "target" : "targets"}. The average result is for the whole set, after costs.</p>
            <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{portfolioStatements(x).map((s) => <li key={s}>{s}</li>)}</ul>
            <LineChart x={ns} label="Chance that every target fails against the number of targets drilled" xLabel="Targets drilled" xText={String} yText={pct} xTicks={[0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * nTop))}
              series={[{ name: `Targets linked (${x.rho})`, y: f.linked.slice(0, nTop + 1) }, { name: "Targets unrelated", y: f.alone.slice(0, nTop + 1) }]} mark={{ at: x.n, text: `yours: ${x.n}` }} level={{ at: x.risk, text: `acceptable: ${pct(x.risk)}` }} />
            <details className="text-xs text-gray-300"><summary className="cursor-pointer">Table: chance that all fail</summary>
              <table className="mt-1 w-full max-w-sm"><thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Targets drilled</th><th className="text-right font-medium">Linked</th><th className="text-right font-medium">Unrelated</th></tr></thead>
                <tbody>{rows.map((n) => <tr key={n} className="border-t border-gray-800"><td className="py-1 tabular-nums">{n}</td><td className="text-right tabular-nums">{pct(f.linked[n])}</td><td className="text-right tabular-nums">{pct(f.alone[n])}</td></tr>)}</tbody></table>
            </details>
          </section>
        </div>
        <ul className={`list-disc space-y-1 ${box} pl-8 text-xs text-gray-300`}>{LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
      </main>
    </div>
  );
}
