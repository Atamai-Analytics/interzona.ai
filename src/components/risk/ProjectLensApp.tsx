"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { STAGES, VIEWS, LENS_LIMITS, ODDS_NOTE, ODDS_SOURCE, SIGN, chanceOf, spendOf, excludedGroups, lensRows, lensStatements, money, rateKey, rateText, readLens, startState, viewText, writeLens, type Excluded, type LensProject, type LensState, type Money, type Own } from "@/lib/projectlens";
import { HowItWorks } from "@/components/risk/HowItWorks";
import { Num } from "@/components/risk/Num";
import { csvWithCredits } from "@/lib/csv";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

// Project lens (/tools/projects): development and exploration projects ranked by the study's own NPV or by a risk-adjusted view, with every assumption
// on screen. Maths and wording in src/lib/projectlens.ts.

const BAR = "#338ced";
type Data = { projects: LensProject[]; excluded: Excluded[]; credits: string[] };
const month = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "no date");
const stageOfKey = (k: string) => STAGES.find((s) => s.key === k)!;
const box = "rounded border border-gray-800 bg-gray-900/50 p-3";

/** US$ amount, with the study's own figure under it when it was converted. */
function Amount({ m }: { m: Money | null }) {
  if (!m) return <span className="text-gray-500">not given</span>;
  return <><span>{money(m.usd)}</span>{m.fx && <span className="block text-[11px] text-gray-400" title={`Converted at ${m.fx.rate.toFixed(3)} per US$ (average for ${month(`${m.fx.month}-01`)})`}>{money(m.orig, SIGN[m.cur])}</span>}</>;
}

/** fullLab: the visitor may also use the other Decision Lab tools (the owner). */
export function ProjectLensApp({ fullLab = false }: { fullLab?: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [st, setSt] = useState<LensState>(startState);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    setSt(readLens(new URLSearchParams(window.location.search)));
    setReady(true);
    fetch("/api/project-lens").then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setData(j); }).catch((e) => setError(e.message || "The project data could not be loaded."));
  }, []);
  useEffect(() => { // keep the view and assumptions in the page address, so they can be shared
    if (!ready) return;
    const p = new URLSearchParams(window.location.search);
    writeLens(p, st);
    window.history.replaceState(null, "", `${window.location.pathname}${p.size ? `?${p}` : ""}`);
  }, [st, ready]);

  const all = useMemo(() => data?.projects ?? [], [data]);
  const list = useMemo(() => lensRows(all, st), [all, st]);
  const view = VIEWS.find((v) => v.key === st.view)!;
  const useP = st.view === "ev", useS = st.view === "ev" || st.view === "breakeven";
  const top = Math.max(0, ...list.map((x) => x.value ?? 0));
  const minerals = [...new Set(all.map((r) => r.mineral))].sort(), rates = [...new Set(all.map(rateKey))].sort((a, b) => +a - +b);
  const set = (p: Partial<LensState>) => setSt({ ...st, ...p });
  const setOwn = (id: number, p: Partial<Own>) => set({ per: { ...st.per, [id]: { ...(st.per[id] ?? { p: null, s: null }), ...p } } });
  const dropOwn = (id: number) => set({ per: Object.fromEntries(Object.entries(st.per).filter(([k]) => +k !== id)) });
  const filtered = st.mineral || st.rate || st.stage || st.since;

  const csv = () => {
    const a = document.createElement("a");
    const cols = ["Project", "Company", "Country", "Mineral", "Status", "Study", "Study date", "Discount rate (%)", `${view.label}${st.view === "ev" ? " (US$m)" : st.view === "breakeven" ? " (%)" : st.view === "npv" ? " (US$m)" : ""}`, "Rank in this view", "Rank on headline NPV", "Post-tax NPV (US$m)", "Initial capex (US$m)", "Total capex (US$m)", "NPV as published (millions)", "Capex as published (millions)", "Price case", ...(useP ? ["Assumed chance of success (%)"] : []), ...(useS ? ["Assumed early spending (US$m)"] : []), "Source", "Source link"];
    const r1 = (v: number | null | undefined, k = 1) => (v === null || v === undefined ? null : +(v * k).toFixed(3));
    const rows = list.map(({ row: r, value, rank, npvRank }) => [r.name, r.company, r.country, r.mineral, r.status, stageOfKey(r.stage).long, r.date, r.rate, r1(value, st.view === "breakeven" ? 100 : 1), rank, npvRank, r1(r.npv.usd), r1(r.capex?.usd), r1(r.total?.usd), `${r.npv.orig} ${r.npv.cur}`, r.capex ? `${r.capex.orig} ${r.capex.cur}` : null, r.price, ...(useP ? [r1(chanceOf(st, r), 100)] : []), ...(useS ? [r1(spendOf(st, r))] : []), r.title, r.url]);
    a.href = URL.createObjectURL(new Blob([csvWithCredits(cols, rows, [...(data?.credits ?? []), ...(useS ? ["Chance of success and early spending are assumptions set by the user, not sourced values"] : []), ...(useP ? [`Starting chances for scoping studies and FS: ${ODDS_SOURCE}`] : [])])], { type: "text/csv" }));
    a.download = `project_lens_${st.view}.csv`;
    a.click();
  };
  const select = (label: string, value: string, onChange: (v: string) => void, opts: [string, string][]) => (
    <label className="flex items-center gap-1.5 text-xs text-gray-300">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded border border-gray-700 bg-gray-900 px-2 py-1">{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
  );
  const cols = 8 + (useP ? 1 : 0) + (useS ? 1 : 0) + (st.view === "npv" ? -2 : 0);

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Project lens</h1>
        <p className="text-xs text-gray-400">Mining projects ranked by their study&apos;s own value, and again once the odds and early costs are counted.</p>
        <div className="ml-auto flex gap-3 text-xs">{fullLab && <><Link href="/tools/explore" className="text-lime-300 hover:underline">Explore or wait</Link><Link href="/tools/games" className="text-lime-300 hover:underline">Strategy games</Link></>}<Link href="/tools/exposure" className="text-violet-300 hover:underline">Country exposure</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-3 p-4">
        {fullLab && !DECISION_LAB_FOR_GUESTS && <p className="text-xs text-gray-500">This page is a preview: guests see it only if you switch it on for their invitation.</p>}
        <HowItWorks tool="projects" />
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        {!data && !error && <p className="text-sm text-gray-400">Loading…</p>}
        {data && (
          <>
            <div className={`${box} text-sm`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-medium">Rank projects by</span>
                {VIEWS.map((v) => <button key={v.key} aria-pressed={v.key === st.view} onClick={() => set({ view: v.key })} className={`rounded border px-2.5 py-1 text-xs ${v.key === st.view ? "border-sky-600 bg-sky-950/50 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{v.label}</button>)}
              </div>
              <p className="mb-2 text-xs text-gray-300">{view.serves}</p>
              {useS && (
                <div className="mb-2 rounded border border-amber-900/70 bg-amber-950/20 p-2 text-xs text-amber-100">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span className="font-medium">Your assumptions:</span>
                    {useP && <span className="flex flex-wrap items-center gap-x-3 gap-y-2">chance of reaching production
                      {STAGES.map((s) => <label key={s.key} className="flex items-center gap-1" title={s.long}>{s.label} <Num label={`Chance of success, ${s.long}, percent`} value={st.p[s.key]} scale={100} max={100} onChange={(v) => set({ p: { ...st.p, [s.key]: v } })} />%</label>)}</span>}
                    <span className="flex flex-wrap items-center gap-1.5">spending before the build decision US$<Num label="Fixed early spending, US$ million" value={st.fixed} max={100000} onChange={(v) => set({ fixed: v })} />m plus <Num label="Early spending as a percent of initial capex" value={st.share} scale={100} max={100} onChange={(v) => set({ share: v })} />% of initial capex</span>
                    <button onClick={() => { const d = startState(); set({ p: d.p, fixed: d.fixed, share: d.share, per: {} }); }} className="rounded border border-amber-900 px-2 py-0.5 hover:bg-amber-950/50">Reset</button>
                  </div>
                  <p className="mt-1.5 text-amber-200/70">{useP ? ODDS_NOTE : "The starting values are placeholders with no source."} Set your own, here or for one project in the table.</p>
                </div>
              )}
              <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{lensStatements(all, st).map((s) => <li key={s}>{s}</li>)}</ul>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {select("Mineral", st.mineral, (mineral) => set({ mineral }), [["", "All"], ...minerals.map((m): [string, string] => [m, m])])}
              {select("Discount rate", st.rate, (rate) => set({ rate }), [["", "All"], ...rates.map((r): [string, string] => [r, r === "none" ? "Not recorded" : `${r}%`])])}
              {select("Study", st.stage, (stage) => set({ stage }), [["", "All"], ...STAGES.map((s): [string, string] => [s.key, s.label])])}
              {select("Published since", st.since, (since) => set({ since }), [["", "Any year"], ...["2020", "2023", "2025", "2026"].map((y): [string, string] => [y, y])])}
              {filtered && <button onClick={() => set({ mineral: "", rate: "", stage: "", since: "" })} className="text-xs text-sky-300 hover:underline">Clear filters</button>}
              <span className="ml-auto text-xs text-gray-400">{list.length} of {all.length} projects · {data.excluded.length} excluded</span>
              <button onClick={csv} disabled={!list.length} className="rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800 disabled:opacity-40">CSV</button>
            </div>

            <div className={`overflow-x-auto ${box}`}>
              <table className="w-full min-w-[900px] text-xs">
                <thead className="text-gray-400"><tr className="align-bottom">
                  <th className="py-1 pr-3 text-right font-medium">Rank</th><th className="text-left font-medium">Project</th><th className="pl-3 text-left font-medium">Study and price case</th><th className="pl-2 text-right font-medium">Rate</th>
                  {st.view !== "npv" && <th className="pl-3 text-right font-medium">NPV</th>}<th className="pl-3 text-right font-medium">Initial capex</th>
                  {useP && <th className="pl-3 text-right font-medium" title="Your chance of reaching production">Chance %</th>}{useS && <th className="pl-2 text-right font-medium" title="Your spending before the build decision, US$ million">Early US$m</th>}
                  <th className="w-[14%] pl-3 text-left font-medium">{view.label}</th>
                  {st.view !== "npv" && <th className="pl-2 text-right font-medium" title="Rank on headline NPV, and places higher (+) or lower (-) in this view">NPV rank</th>}
                </tr></thead>
                <tbody>{list.map(({ row: r, value, rank, tied, npvRank, change }) => {
                  const own = st.per[r.id], s = spendOf(st, r), isOpen = open === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className={`border-t border-gray-800 align-top ${rank === null ? "text-gray-400" : ""}`}>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{rank === null ? "–" : `${tied ? "=" : ""}${rank}`}</td>
                        <td className="max-w-[230px] py-1.5 pr-1"><button aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : r.id)} className="text-left hover:underline">{r.name}</button><span className="block text-[11px] text-gray-400">{[r.country, r.mineral === "Not recorded" ? "mineral not recorded" : r.mineral].filter(Boolean).join(" · ")}</span></td>
                        <td className="max-w-[180px] py-1.5 pl-3"><span title={stageOfKey(r.stage).long}>{stageOfKey(r.stage).label}</span>, {month(r.date)}<span className="line-clamp-2 text-[11px] text-gray-400" title={r.price ?? undefined}>{r.price ?? "price case not recorded"}</span></td>
                        <td className={`py-1.5 pl-2 text-right tabular-nums ${r.rate === null ? "text-gray-500" : ""}`}>{rateText(r.rate)}</td>
                        {st.view !== "npv" && <td className="whitespace-nowrap py-1.5 pl-3 text-right tabular-nums"><Amount m={r.npv} /></td>}
                        <td className="whitespace-nowrap py-1.5 pl-3 text-right tabular-nums"><Amount m={r.capex} /></td>
                        {useP && <td className={`py-1.5 pl-3 text-right ${own?.p != null ? "text-amber-200" : ""}`}><Num label={`${r.name}: chance of success, percent`} value={chanceOf(st, r)} scale={100} max={100} onChange={(p) => setOwn(r.id, { p })} /></td>}
                        {useS && <td className={`py-1.5 pl-2 text-right ${own?.s != null ? "text-amber-200" : ""}`}><Num width="w-14" label={`${r.name}: early spending, US$ million`} value={s === null ? null : Math.round(s * 10) / 10} max={100000} onChange={(v) => setOwn(r.id, { s: v })} />{own && <button onClick={() => dropOwn(r.id)} className="block w-full text-right text-[11px] text-gray-400 hover:underline">reset</button>}</td>}
                        <td className="py-1.5 pl-3"><div className="flex items-center gap-1.5">
                          {st.view !== "breakeven" && <div className="h-3 flex-1 rounded-sm bg-gray-800"><div className="h-3 rounded-sm" style={{ width: `${top && value ? Math.max(0, (100 * value) / top) : 0}%`, background: BAR }} /></div>}
                          <span className={`whitespace-nowrap tabular-nums ${st.view === "breakeven" ? "" : "w-16 text-right"} ${value !== null && value < 0 ? "text-red-300" : ""}`}>{viewText(value, st.view)}</span></div>
                          {st.view === "npv" && r.npv.fx && <span className="block text-right text-[11px] text-gray-400" title={`Converted at ${r.npv.fx.rate.toFixed(3)} per US$`}>{money(r.npv.orig, SIGN[r.npv.cur])}</span>}</td>
                        {st.view !== "npv" && <td className="whitespace-nowrap py-1.5 pl-2 text-right tabular-nums">{npvRank} <span className={`inline-block w-9 ${change && change > 0 ? "text-sky-300" : "text-gray-400"}`}>{change === null ? "" : change > 0 ? `+${change}` : change === 0 ? "" : change}</span></td>}
                      </tr>
                      {isOpen && (
                        <tr className="bg-gray-900/80"><td /><td colSpan={cols - 1} className="space-y-1.5 px-0 pb-3 pr-3 pt-1 text-gray-300">
                          <p>{[r.company, r.status === "DEVELOPMENT" ? "development stage" : "exploration stage", r.irr && `post-tax IRR ${r.irr.replace(/ ?%$/, "%")}`, r.total && `total capital ${money(r.total.usd)}${r.total.fx ? ` (${money(r.total.orig, SIGN[r.total.cur])})` : ""}`].filter(Boolean).join(" · ")}</p>
                          {r.detail && <p><b className="font-medium">NPV:</b> {r.detail}</p>}
                          {r.price && <p><b className="font-medium">Price case:</b> {r.price}</p>}
                          {r.notes.map((n) => <p key={n}>{n}</p>)}
                          <p><b className="font-medium">Source:</b> {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-sky-300 hover:underline">{r.title}</a> : r.title}</p>
                        </td></tr>
                      )}
                    </Fragment>
                  );
                })}</tbody>
              </table>
              <p className="mt-2 text-xs text-gray-500">Ranks are within the projects shown. &quot;–&quot;: a figure this view needs is missing. Click a project for its source, price case and cautions.</p>
            </div>

            <details className={`${box} text-xs text-gray-300`}>
              <summary className="cursor-pointer text-sm text-gray-200">{data.excluded.length} projects excluded: no usable post-tax NPV</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{excludedGroups(data.excluded).map(([why, ps]) => <li key={why}><b>{why} ({ps.length})</b>: {ps.map((p) => p.name).join("; ")}</li>)}</ul>
              <p className="mt-2">Producing mines and mines on care and maintenance are left out as well.</p>
            </details>
            <div className={`${box} text-xs text-gray-300`}>
              <ul className="list-disc space-y-1 pl-5">{LENS_LIMITS.map((l) => <li key={l}>{l}</li>)}<li><b>Credits</b>: {data.credits.join("; ")}.</li></ul>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
