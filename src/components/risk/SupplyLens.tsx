"use client";

import { useState } from "react";
import { usd, scoreOf, type Basis, type ExpRow } from "@/lib/exposure";
import { LENSES, LENS_LIMITS, START, assumeOf, controlledUsd, banUsd, lensRows, lensStatements, lensText, type Assume, type LensState } from "@/lib/supplylens";

// Supply lens panel of /tools/exposure: one importer's mineral stages ranked by a chosen payoff, beside their rank on the exposure score.

const BAR = "#338ced";

/** A number box that keeps what is typed and only passes on valid values; shows red while the text is not usable. */
function Num({ value, onChange, max, label, scale = 1 }: { value: number; onChange: (v: number) => void; max: number; label: string; scale?: number }) {
  const shown = String(Math.round(value * scale * 1000) / 1000);
  const [text, setText] = useState<string | null>(null);
  const good = (t: string) => t.trim() !== "" && Number.isFinite(+t) && +t >= 0 && +t <= max;
  return <input aria-label={label} inputMode="decimal" value={text ?? shown} onBlur={() => setText(null)}
    onChange={(e) => { setText(e.target.value); if (good(e.target.value)) onChange(+e.target.value / scale); }}
    className={`w-12 rounded border bg-gray-900 px-1 py-0.5 text-right tabular-nums ${text !== null && !good(text) ? "border-red-600" : "border-gray-700"}`} />;
}

export function SupplyLens({ importerName, rows, basis, state, setState, onCsv }: {
  importerName: string; rows: ExpRow[]; basis: Basis; state: LensState; setState: (s: LensState) => void;
  onCsv: (cols: string[], rows: (string | number | null)[][], notes: string[]) => void;
}) {
  const lens = LENSES.find((l) => l.key === state.lens)!;
  const list = lensRows(rows, state, basis);
  const top = Math.max(...list.map((x) => x.value), 0);
  const loss = state.lens === "loss";
  const setOne = (id: number, a: Assume) => setState({ ...state, per: { ...state.per, [id]: a } });
  const dropOne = (id: number) => setState({ ...state, per: Object.fromEntries(Object.entries(state.per).filter(([k]) => +k !== id)) });
  const unit = state.lens === "score" ? "score 0-100" : "US$m a year";

  const csv = () => onCsv(
    ["Mineral", "Stage", `${lens.label} (${unit})`, "Rank under this lens", "Rank on exposure score", "Exposure score", "Imports (US$m/yr, 2022-24)", "Controlled dollars 2024 (US$m)", "Controlled dollars with 2025 measures (US$m)", "Ban or quota dollars (US$m)", ...(loss ? ["Assumed chance of a cut (%)", "Assumed share replaceable (%)", "Assumed value lost per dollar"] : [])],
    list.map(({ row: r, value, rank, scoreRank }) => { const a = assumeOf(state, r); return [r.mineral_label, r.stage, +value.toFixed(3), rank, scoreRank, scoreOf(r, basis), r.imports_usd_m, +controlledUsd(r, "2024").toFixed(3), +controlledUsd(r, "2025").toFixed(3), +banUsd(r).toFixed(3), ...(loss ? [a.q * 100, a.s * 100, a.m] : [])]; }),
    [`Restrictions counted: ${basis === "2025" ? "OECD inventory 2024 plus listed 2025 measures" : "OECD inventory 2024"}`, ...(loss ? ["Expected loss uses assumptions entered by the user, not sourced values"] : [])]);

  return (
    <>
      <div className="rounded border border-gray-800 bg-gray-900/50 p-3 text-sm">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="font-medium">{importerName}: rank minerals by</span>
          {LENSES.map((l) => <button key={l.key} aria-pressed={l.key === state.lens} onClick={() => setState({ ...state, lens: l.key })} className={`rounded border px-2.5 py-1 text-xs ${l.key === state.lens ? "border-sky-600 bg-sky-950/50 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{l.label}</button>)}
        </div>
        <p className="mb-2 text-xs text-gray-300">{lens.serves}</p>
        {loss && (
          <div className="mb-2 rounded border border-amber-900/70 bg-amber-950/20 p-2 text-xs text-amber-100">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="font-medium">Your assumptions, all minerals:</span>
              <label className="flex items-center gap-1.5">chance the supply is cut <Num label="Chance the controlled supply is cut, percent" value={state.all.q} scale={100} max={100} onChange={(q) => setState({ ...state, all: { ...state.all, q } })} />%</label>
              <label className="flex items-center gap-1.5">replaceable in time <Num label="Share replaceable in time, percent" value={state.all.s} scale={100} max={100} onChange={(s) => setState({ ...state, all: { ...state.all, s } })} />%</label>
              <label className="flex items-center gap-1.5">value lost per dollar missing <Num label="Value lost per dollar of missing input" value={state.all.m} max={1000} onChange={(m) => setState({ ...state, all: { ...state.all, m } })} />{state.all.m === 1 && <span className="text-amber-200/70">(import bill only)</span>}</label>
              <button onClick={() => setState({ ...state, all: { ...START }, per: {} })} className="rounded border border-amber-900 px-2 py-0.5 hover:bg-amber-950/50">Reset</button>
            </div>
            <p className="mt-1.5 text-amber-200/70">Starting values are placeholders with no source. Set your own, here or for one mineral in the table.</p>
          </div>
        )}
        <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{lensStatements(importerName, rows, state, basis).map((s) => <li key={s}>{s}</li>)}</ul>
      </div>

      <div className="overflow-x-auto rounded border border-gray-800 bg-gray-900/50 p-3">
        <div className="mb-2 flex items-center gap-2 text-sm"><span className="font-medium">By mineral stage: {lens.label.toLowerCase()}</span><button onClick={csv} className="ml-auto rounded border border-gray-700 px-2 py-0.5 text-xs hover:bg-gray-800">CSV</button></div>
        <table className="w-full min-w-[560px] text-xs">
          <thead className="text-gray-400"><tr>
            <th className="py-1 pr-3 text-right font-medium">Rank</th><th className="text-left font-medium">Mineral and stage</th>
            {loss && <><th className="pl-3 text-right font-medium" title="Chance the controlled supply is cut">Cut %</th><th className="text-right font-medium" title="Share replaceable in time">Repl. %</th><th className="text-right font-medium" title="Value lost per dollar of missing input">Per $</th><th /></>}
            <th className={`pl-3 font-medium ${loss ? "text-right" : "w-[34%] text-left"}`}>{lens.label}{state.lens === "score" ? "" : "/yr"}</th>
            {state.lens !== "score" && <>{!loss && <th className="text-right font-medium">Score</th>}<th className="text-right font-medium">Score rank</th><th className="pl-2 text-right font-medium" title="Places higher (+) or lower (-) than on the exposure score">Change</th></>}
            <th className="pl-3 text-right font-medium">Imports/yr</th>
          </tr></thead>
          <tbody>{list.map(({ row: r, value, other, rank, tied, scoreRank, change }) => {
            const a = assumeOf(state, r), own = !!state.per[r.stage_id];
            return (
              <tr key={r.stage_id} className={`border-t border-gray-800 ${rank === null ? "text-gray-500" : ""}`} title={[r.controlled_suppliers ? `Restricted suppliers 2024: ${r.controlled_suppliers}` : "", r.measures_2025 ? `2025: ${r.measures_2025}` : ""].filter(Boolean).join("\n")}>
                <td className="py-1 pr-3 text-right tabular-nums">{rank === null ? "–" : `${tied ? "=" : ""}${rank}`}</td>
                <td className="py-1">{r.mineral_label.replace(/ \(.*\)$/, "")} <span className="text-gray-400">{r.stage.replace(" / metal", "")}</span></td>
                {loss && <>
                  {(["q", "s", "m"] as const).map((k) => <td key={k} className={`pl-2 text-right ${own ? "text-amber-200" : ""}`}><Num label={`${r.mineral_label} ${r.stage}: ${k === "q" ? "chance of a cut, percent" : k === "s" ? "share replaceable, percent" : "value lost per dollar"}`} value={a[k]} scale={k === "m" ? 1 : 100} max={k === "m" ? 1000 : 100} onChange={(v) => setOne(r.stage_id, { ...a, [k]: v })} /></td>)}
                  <td className="w-12 pl-1">{own && <button onClick={() => dropOne(r.stage_id)} className="text-gray-400 hover:underline">reset</button>}</td>
                </>}
                <td className="pl-3"><div className={`flex items-center gap-1.5 ${loss ? "justify-end" : ""}`} title={other !== value ? `${basis === "2025" ? "2024 restrictions only" : "With 2025 measures"}: ${lensText(other, state.lens)}` : undefined}>
                  {!loss && <div className="h-3 flex-1 rounded-sm bg-gray-800"><div className="h-3 rounded-sm" style={{ width: `${top ? (100 * value) / top : 0}%`, background: BAR }} /></div>}
                  <span className="w-[5.5rem] whitespace-nowrap text-right tabular-nums">{lensText(value, state.lens)}</span></div></td>
                {state.lens !== "score" && <>{!loss && <td className="text-right tabular-nums">{scoreOf(r, basis)}</td>}<td className="text-right tabular-nums">{scoreRank}</td>
                  <td className={`pl-2 text-right tabular-nums ${change && change > 0 ? "text-sky-300" : ""}`}>{change === null ? "–" : change > 0 ? `+${change}` : change}</td></>}
                <td className="pl-3 text-right tabular-nums text-gray-300">{usd(r.imports_usd_m)}</td>
              </tr>
            );
          })}</tbody>
        </table>
        <p className="mt-2 text-xs text-gray-500">&quot;–&quot;: nothing counted under this lens. &quot;=&quot;: tied. Hover a row for the restricted suppliers and 2025 measures.</p>
      </div>
      <ul className="list-disc space-y-1 rounded border border-gray-800 bg-gray-900/50 p-3 pl-8 text-xs text-gray-300">{LENS_LIMITS.map((l) => <li key={l}>{l}</li>)}</ul>
    </>
  );
}
