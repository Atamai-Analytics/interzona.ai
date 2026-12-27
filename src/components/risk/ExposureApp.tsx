"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { rankCountries, mineralScores, countryStatements, scoreOf, meanOf, highOf, usd, METHOD, MAJOR_USD_M, HIGH, MINERAL_LABELS, type Basis, type ExpRow, type ExpSummary } from "@/lib/exposure";
import { readLens, REF_INFO, startState, writeLens, type LensState, type Refs } from "@/lib/supplylens";
import { SupplyLens } from "@/components/risk/SupplyLens";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";
import { csvWithCredits } from "@/lib/csv";

// Country exposure index (/tools/exposure): for each importing country (EU-27 as one bloc), how much of its critical-mineral imports come
// from suppliers with export restrictions, and from how few suppliers. Same wording as the country_exposure chat tool (src/lib/exposure.ts).

// Sequential single hue (dataviz reference blue) for score bars; the other basis is a gray tick.
const BAR = "#338ced", TICK = "#9ca3af";
type Data = { summary: ExpSummary[]; rows: ExpRow[]; credits: string[]; refs?: Refs | null };

function ScoreBar({ v, other, title }: { v: number; other?: number; title?: string }) {
  return (
    <div className="relative h-3 w-full rounded-sm bg-gray-800" title={title}>
      <div className="h-3 rounded-sm" style={{ width: `${Math.min(100, v)}%`, background: BAR }} />
      {other !== undefined && other !== v && <div className="absolute top-[-2px] h-4 w-0.5" style={{ left: `${Math.min(100, other)}%`, background: TICK }} />}
      <div className="absolute top-0 h-3 border-l border-dashed border-gray-500" style={{ left: `${HIGH}%` }} />
    </div>
  );
}

function download(name: string, cols: string[], rows: (string | number | null)[][], credits: string[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csvWithCredits(cols, rows, credits)], { type: "text/csv" }));
  a.download = name;
  a.click();
}

/** lab: show the supply lens (Decision Lab), decided on the server. */
/** lab: show the supply lens; preview: tell the owner who can see it. */
export function ExposureApp({ lab = false, preview = false }: { lab?: boolean; preview?: boolean }) {
  const [summary, setSummary] = useState<ExpSummary[] | null>(null);
  const [credits, setCredits] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [basis, setBasis] = useState<Basis>("2024");
  const [majorOnly, setMajorOnly] = useState(true);
  const [sel, setSel] = useState<string>("EU27");
  const [mineral, setMineral] = useState<string>("");
  const [rows, setRows] = useState<ExpRow[]>([]);
  const [refs, setRefs] = useState<Refs | null>(null);
  const [loading, setLoading] = useState(false);
  const [lens, setLens] = useState<LensState>(startState);
  const [lensOpen, setLensOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("c")) setSel(p.get("c")!.toUpperCase());
    if (p.get("m")) setMineral(p.get("m")!);
    if (p.get("b") === "2025") setBasis("2025");
    const l = lab ? readLens(p) : null;
    if (l) { setLens(l); setLensOpen(true); }
    setReady(true);
  }, [lab]);
  useEffect(() => { // keep the lens and its assumptions in the page address, so a view can be shared
    if (!ready) return;
    const u = new URL(window.location.href);
    writeLens(u.searchParams, lab && lensOpen ? lens : null);
    window.history.replaceState(null, "", u.toString());
  }, [ready, lab, lens, lensOpen]);
  useEffect(() => {
    if (!ready) return; // wait for the page address to be read, so a link to one country does not also load the default one
    let stale = false; // a slower answer for an earlier choice must not replace the current one
    const q = mineral ? `m=${encodeURIComponent(mineral)}` : `c=${encodeURIComponent(sel)}`;
    setLoading(true);
    fetch(`/api/exposure?${q}`).then((r) => r.json()).then((j: Data & { error?: string }) => {
      if (stale) return;
      if (j.error) { setError(j.error); return; }
      setSummary(j.summary); setCredits(j.credits); setRows(j.rows); setRefs(j.refs ?? null);
    }).catch(() => { if (!stale) setError("Could not load the exposure data. Please reload the page."); }).finally(() => { if (!stale) setLoading(false); });
    const u = new URL(window.location.href);
    u.searchParams.delete("c"); u.searchParams.delete("m");
    if (mineral) u.searchParams.set("m", mineral); else u.searchParams.set("c", sel);
    if (basis === "2025") u.searchParams.set("b", "2025"); else u.searchParams.delete("b");
    window.history.replaceState(null, "", u.toString());
    return () => { stale = true; };
  }, [ready, sel, mineral, basis]);

  const ranked = useMemo(() => (summary ? rankCountries(summary, basis, majorOnly ? MAJOR_USD_M : 0) : []), [summary, basis, majorOnly]);
  const cur = summary?.find((s) => s.importer === sel) ?? null;
  const other: Basis = basis === "2025" ? "2024" : "2025";
  const countryRows = useMemo(() => (mineral ? [] : rows.filter((r) => r.importer === sel)), [mineral, rows, sel]);
  const ms = useMemo(() => mineralScores(countryRows, basis), [countryRows, basis]);
  const statements = useMemo(() => (cur && !mineral && countryRows.length ? countryStatements(cur, countryRows, basis, summary ?? undefined) : []), [cur, countryRows, basis, summary, mineral]);

  // one mineral across importers: highest-scoring stage per importer, major importers (or all)
  const byMineral = useMemo(() => {
    if (!mineral || !summary) return [];
    const keep = new Set(ranked.map((s) => s.importer));
    const best = new Map<string, ExpRow>();
    for (const r of rows) if (keep.has(r.importer)) { const b = best.get(r.importer); if (!b || scoreOf(r, basis) > scoreOf(b, basis)) best.set(r.importer, r); }
    return [...best.values()].sort((a, b) => scoreOf(b, basis) - scoreOf(a, basis) || b.imports_usd_m - a.imports_usd_m);
  }, [mineral, rows, ranked, summary, basis]);

  const csvRanking = () => download("country_exposure_ranking.csv", ["Importer", "ISO", "Imports (US$m/yr, 2022-24)", "Mean score 2024", "Mean score with 2025 measures", "Minerals scoring 50+ (2024)", "Minerals imported", "Most exposed (2024)", "Most exposed (with 2025)"],
    ranked.map((s) => [s.importer_name, s.importer, s.imports_usd_m, s.mean_score, s.mean_score_2025, s.minerals_50_plus, s.minerals_imported, s.most_exposed, s.most_exposed_2025]), credits);
  const csvRows = () => download(`country_exposure_${mineral || sel}.csv`, ["Importer", "Mineral", "Stage", "Imports (US$m/yr)", "Top supplier", "Top share (%)", "From restricted suppliers 2024 (%)", "Of which ban/quota (%)", "Supplier HHI", "Restricted suppliers 2024", "Score 2024", "Score with 2025 measures", "2025 measures"],
    rows.map((r) => [r.importer_name, r.mineral_label, r.stage, r.imports_usd_m, r.top_supplier_name, r.top_supplier_share_pct, r.controlled_share_pct, r.ban_quota_share_pct, r.supplier_hhi, r.controlled_suppliers, r.score, r.score_2025, r.measures_2025]), credits);

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Country exposure</h1>
        <p className="text-xs text-gray-400">How much of each country&apos;s critical-mineral imports come from suppliers that restrict exports, and from how few suppliers.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href={`/tools/exposure/heatmap${basis === "2025" ? "?b=2025" : ""}`} className="text-violet-300 hover:underline">Heat map</Link>{lab && <Link href="/tools/projects" className="text-lime-300 hover:underline">Project lens</Link>}<Link href="/tools/capacity-gaps" className="text-sky-300 hover:underline">Capacity gaps</Link><Link href="/tools/risk/simulator" className="text-amber-300 hover:underline">Simulator</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-400">Restrictions counted:</span>
          {(["2024", "2025"] as Basis[]).map((b) => <button key={b} onClick={() => setBasis(b)} aria-pressed={b === basis} className={`rounded border px-3 py-1 ${b === basis ? "border-amber-600 bg-amber-950/40 text-amber-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{b === "2024" ? "In force in 2024 (OECD)" : "Plus 2025 measures"}</button>)}
          <label className="ml-3 flex items-center gap-1.5 text-xs text-gray-300"><input type="checkbox" checked={majorOnly} onChange={(e) => setMajorOnly(e.target.checked)} />Major importers only (US$1bn+ a year)</label>
          <span className="ml-auto text-gray-400">View by mineral:</span>
          <select aria-label="Mineral" className="rounded border border-gray-700 bg-gray-900 px-2 py-1 text-sm" value={mineral} onChange={(e) => setMineral(e.target.value)}>
            <option value="">(country view)</option>
            {MINERAL_LABELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {!summary && !error && <p className="text-sm text-gray-400">Loading…</p>}
        {summary && (
          <div className="grid gap-3 lg:grid-cols-[420px_minmax(0,1fr)]">
            <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
              <div className="mb-2 flex items-center gap-2 text-sm"><span className="font-medium">Ranking ({ranked.length} importers)</span><button onClick={csvRanking} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">CSV</button></div>
              <table className="w-full text-xs">
                <thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Importer</th><th className="text-right font-medium">Imports/yr</th><th className="w-[38%] pl-2 text-left font-medium">Mean score</th><th className="text-right font-medium" title={`Minerals scoring ${HIGH} or more`}>{HIGH}+</th></tr></thead>
                <tbody>{ranked.map((s) => (
                  <tr key={s.importer} onClick={() => { setMineral(""); setSel(s.importer); }} className={`cursor-pointer border-t border-gray-800 ${!mineral && sel === s.importer ? "bg-gray-800/60" : "hover:bg-gray-800/30"}`}>
                    <td className="py-1 pr-1">{s.importer_name}</td>
                    <td className="text-right tabular-nums text-gray-300">{usd(s.imports_usd_m)}</td>
                    <td className="pl-2"><div className="flex items-center gap-1.5"><ScoreBar v={meanOf(s, basis)} other={meanOf(s, other)} title={`${basis}: ${meanOf(s, basis)}; ${other}: ${meanOf(s, other)}`} /><span className="w-8 text-right tabular-nums">{meanOf(s, basis).toFixed(0)}</span></div></td>
                    <td className="text-right tabular-nums text-gray-300">{highOf(s, basis)}</td>
                  </tr>
                ))}</tbody>
              </table>
              <p className="mt-2 text-xs text-gray-500">Bar: mean score 0-100 over the minerals imported; gray tick: the other view; dashed line: {HIGH}. Click a country.</p>
            </div>

            <div className="space-y-3">
              {lab && !mineral && cur && (
                <div className="flex items-center gap-2 text-sm">
                  {([[false, "Exposure"], [true, "Supply lens"]] as const).map(([v, l]) => <button key={l} aria-pressed={lensOpen === v} onClick={() => { if (v && !lensOpen) setBasis("2025"); setLensOpen(v); }} className={`rounded border px-3 py-1 ${lensOpen === v ? "border-sky-600 bg-sky-950/50 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{l}</button>)}
                  {preview && !DECISION_LAB_FOR_GUESTS && <span className="text-xs text-gray-500">Supply lens is a preview: guests see it only if you switch it on for their invitation.</span>}
                </div>
              )}
              {lab && lensOpen && !mineral && cur && countryRows.length > 0 && (
                <SupplyLens importerName={cur.importer_name} rows={countryRows} refs={refs} basis={basis} state={lens} setState={setLens}
                  onCsv={(cols, out, notes) => download(`supply_lens_${lens.lens}_${sel}.csv`, cols, out, [...credits, ...(refs ? [REF_INFO[refs.kind].credit] : []), ...notes])} />
              )}
              {!(lab && lensOpen) && !mineral && cur && (
                <>
                  <div className="rounded border border-gray-800 bg-gray-900/50 p-3 text-sm">
                    <div className="mb-2 font-medium">{cur.importer_name}</div>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{statements.map((s, i) => <li key={i}>{s}</li>)}</ul>
                  </div>
                  <div className="overflow-x-auto rounded border border-gray-800 bg-gray-900/50 p-3">
                    <div className="mb-2 flex items-center gap-2 text-sm"><span className="font-medium">By mineral (highest-scoring stage)</span>{loading && <span className="text-xs text-gray-500">loading…</span>}<button onClick={csvRows} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">CSV (all stages)</button></div>
                    <table className="w-full min-w-[720px] text-xs">
                      <thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Mineral</th><th className="text-left font-medium">Stage</th><th className="text-right font-medium">Imports/yr</th><th className="pl-3 text-left font-medium">Top supplier</th><th className="text-right font-medium" title="Share of these imports from suppliers with export restrictions in the selected view">Restricted</th><th className="w-[26%] pl-3 text-left font-medium">Score</th></tr></thead>
                      <tbody>{ms.map((r) => (
                        <tr key={r.stage_id} className="border-t border-gray-800" title={[r.controlled_suppliers ? `Restricted suppliers 2024: ${r.controlled_suppliers}` : "", r.measures_2025 ? `2025: ${r.measures_2025}` : ""].filter(Boolean).join("\n")}>
                          <td className="py-1"><button className="text-left hover:underline" onClick={() => setMineral(r.mineral)}>{r.mineral_label}</button></td>
                          <td className="text-gray-300">{r.stage}</td>
                          <td className="text-right tabular-nums text-gray-300">{usd(r.imports_usd_m)}</td>
                          <td className="pl-3">{r.top_supplier_name} <span className="tabular-nums text-gray-400">{r.top_supplier_share_pct.toFixed(0)}%</span></td>
                          <td className="text-right tabular-nums">{(basis === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct).toFixed(0)}%{r.ban_quota_share_pct >= 1 && <span className="text-gray-400"> ({r.ban_quota_share_pct.toFixed(0)}% ban/quota)</span>}</td>
                          <td className="pl-3"><div className="flex items-center gap-1.5"><ScoreBar v={scoreOf(r, basis)} other={scoreOf(r, other)} /><span className="w-7 text-right tabular-nums">{scoreOf(r, basis)}</span></div></td>
                        </tr>
                      ))}</tbody>
                    </table>
                    <p className="mt-2 text-xs text-gray-500">Hover a row for the restricted suppliers and 2025 measures; click a mineral to compare importers.</p>
                  </div>
                </>
              )}
              {mineral && (
                <div className="overflow-x-auto rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="mb-2 flex items-center gap-2 text-sm"><span className="font-medium">{rows[0]?.mineral_label ?? mineral}: importers compared (highest-scoring stage)</span>{loading && <span className="text-xs text-gray-500">loading…</span>}<button onClick={() => setMineral("")} className="rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">Back to {cur?.importer_name ?? "country"}</button><button onClick={csvRows} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">CSV</button></div>
                  {[...new Set(rows.map((r) => (r.measures_2025 ?? "").replace(/ \(\d+% of these imports\)/g, "")).filter(Boolean))].map((m) => <p key={m} className="mb-2 text-xs text-amber-200/80">2025: {m}</p>)}
                  <table className="w-full min-w-[720px] text-xs">
                    <thead className="text-gray-400"><tr><th className="py-1 text-left font-medium">Importer</th><th className="text-left font-medium">Stage</th><th className="text-right font-medium">Imports/yr</th><th className="pl-3 text-left font-medium">Top supplier</th><th className="text-right font-medium">Restricted</th><th className="w-[26%] pl-3 text-left font-medium">Score</th></tr></thead>
                    <tbody>{byMineral.map((r) => (
                      <tr key={r.importer} className="border-t border-gray-800" title={r.controlled_suppliers ? `Restricted suppliers 2024: ${r.controlled_suppliers}` : ""}>
                        <td className="py-1"><button className="text-left hover:underline" onClick={() => { setMineral(""); setSel(r.importer); }}>{r.importer_name}</button></td>
                        <td className="text-gray-300">{r.stage}</td>
                        <td className="text-right tabular-nums text-gray-300">{usd(r.imports_usd_m)}</td>
                        <td className="pl-3">{r.top_supplier_name} <span className="tabular-nums text-gray-400">{r.top_supplier_share_pct.toFixed(0)}%</span></td>
                        <td className="text-right tabular-nums">{(basis === "2025" ? r.controlled_share_2025_pct : r.controlled_share_pct).toFixed(0)}%</td>
                        <td className="pl-3"><div className="flex items-center gap-1.5"><ScoreBar v={scoreOf(r, basis)} other={scoreOf(r, other)} /><span className="w-7 text-right tabular-nums">{scoreOf(r, basis)}</span></div></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300">
                <summary className="cursor-pointer text-sm text-gray-200">Method, sources and limits</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">{METHOD.map((m, i) => <li key={i}>{m}</li>)}<li><b>Credits</b>: {credits.join("; ")}.</li></ul>
              </details>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
