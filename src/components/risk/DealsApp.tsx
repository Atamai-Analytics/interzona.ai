"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { csvWithCredits } from "@/lib/csv";
import { DEALS, mpPayment, serraVerdeMinimum, share, sicomines, type Answer, type Basis, type Deal, type Term } from "@/lib/deals";

// Deal check (/tools/deals): eight minerals deals read against the same five questions. Deals and price terms in src/lib/deals.ts.

type Data = {
  output: Record<string, { year: number; t: Record<string, number> }>; imports: Record<string, { period: string; from: { country: string; share: string }[] }>;
  prices: Record<string, { v: number; month: string; monthly: boolean }>; credits: string[];
};
const QUESTIONS = [
  ["first", "Who goes first?", "The side that acts first carries the risk that the other does not follow."],
  ["firm", "Are the promises firm?", "Firm means the text says a side must do it, not that it intends to."],
  ["exit", "How can a side get out?", "Easy exits make promises worth less; slow ones lock both sides in."],
  ["check", "Can the promises be checked?", "A promise nobody can measure is easy to break."],
  ["other", "Who has other options?", "The side with better options has more bargaining power. This is our judgement."],
] as const;
const BASIS: Record<Basis, { mark: string; short: string; long: string }> = {
  text: { mark: "●", short: "Agreement text", long: "We read the agreement's own text, or a published copy of it." },
  company: { mark: "◐", short: "Company documents", long: "We read the company's description of its own contract, not the contract." },
  "second-hand": { mark: "○", short: "Second-hand", long: "We read studies and reports about the contract, not the contract." },
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const day = (d: string) => { const [y, m, dd] = d.split("-"); return `${dd ? `${+dd} ` : ""}${MONTHS[+m - 1]} ${y}`; };
const nameOf = (c: string) => (c === "Congo (Kinshasa)" ? "DR Congo" : c);
const pct = (v: number) => (v === 0 ? "0%" : v < 1 ? `${v.toFixed(1)}%` : `${Math.round(v)}%`);
const num = (v: number) => Math.round(v).toLocaleString("en-US");
const box = "rounded border border-gray-800 bg-gray-900/50 p-3", th = "px-2 py-1 text-left font-medium";

/** What the price term does at one price: the figure to plot, the headline and the explanation. */
function outcome(kind: Term["kind"], price: number, full: boolean): { v: number; high: number; big: string; text: string } {
  if (kind === "sicomines") {
    const { low, high } = sicomines(price), range = Math.round(low) !== Math.round(high);
    return { v: low, high, big: range ? `$${num(low)} to ${num(high)} million a year` : `$${num(low)} million a year`,
      text: low === 0 ? "At or below $5,200 a tonne nothing is due for public works." : price < 8000 ? "Below $8,000 a tonne the payment shrinks in a straight line." : range ? "The sources differ here: one describes a rise towards 30% extra at $12,000, another says little is added until then." : price >= 12000 ? "From $12,000 a tonne the payment is 30% higher. We found no further rise." : "At $8,000 a tonne the full base payment is due." };
  }
  if (kind === "mp") {
    const v = mpPayment(price, full);
    return { v, high: v, big: v > 0 ? `The government pays $${num(v)}/kg` : v < 0 ? `The company pays $${(-v).toFixed(v > -10 ? 1 : 0)}/kg` : "Nobody pays",
      text: v > 0 ? "The government makes up the gap to $110/kg." : v < 0 ? "Above $110/kg the company hands over 30% of the extra." : price > 110 ? "Until the new plant is at full output, the company keeps everything above $110/kg." : "The price is exactly at the floor." };
  }
  const v = serraVerdeMinimum(price);
  return { v, high: v, big: price > 110 ? "Market price, less a shared gain" : "The buyer pays $110/kg", text: price > 110 ? "Above the floor both sides share the gain, but the split was not found." : `The floor holds. That is $${num(110 - price)}/kg more than the market.` };
}

function PriceTerm({ term, start }: { term: Term; start: Data["prices"][string] | undefined }) {
  const from = start ? Math.min(term.max, Math.max(term.min, Math.round(start.v / term.step) * term.step)) : (term.min + term.max) / 2;
  const [price, setPrice] = useState(from), [full, setFull] = useState(false);
  const now = outcome(term.kind, price, full), steps = Array.from({ length: Math.round((term.max - term.min) / term.step) + 1 }, (_, i) => term.min + i * term.step), at = steps.map((x) => ({ x, ...outcome(term.kind, x, full) }));
  const known = term.kind === "serra-verde" ? at.filter((p) => p.x <= 110) : at;
  const W = 560, H = 210, L = 46, R = 12, T = 12, B = 34, top = Math.max(...at.map((p) => p.high)) * 1.08, low = Math.min(0, ...at.map((p) => p.v)) * 1.08;
  const x = (v: number) => L + ((v - term.min) / (term.max - term.min)) * (W - L - R), y = (v: number) => T + ((top - v) / (top - low)) * (H - T - B);
  const path = (k: "v" | "high") => known.map((p, i) => `${i ? "L" : "M"}${x(p.x).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const gridStep = term.kind === "sicomines" ? 100 : term.kind === "mp" ? 20 : 50, grid = Array.from({ length: 20 }, (_, i) => (i - 5) * gridStep).filter((v) => v >= low && v <= top), ticks = [0, 1, 2, 3, 4].map((i) => term.min + (i * (term.max - term.min)) / 4);
  const axis = term.kind === "sicomines" ? "$ million a year" : term.kind === "mp" ? "$/kg paid by the government" : "$/kg the buyer pays";
  return (
    <div className={box}>
      <h3 className="text-sm font-medium">What if the price moves?</h3>
      <div className="mt-2 grid gap-4 lg:grid-cols-2">
        <div>
          <label className="block text-sm">{term.label}: <b className="tabular-nums">${num(price)}</b>{term.unit.slice(1)}
            <input type="range" min={term.min} max={term.max} step={term.step} value={price} onChange={(e) => setPrice(+e.target.value)} className="mt-1 w-full accent-sky-500" /></label>
          {start && <p className="text-xs text-gray-400">Starts at {start.monthly ? day(start.month) : `the ${start.month.slice(0, 4)} average`}: ${num(start.v)}{term.unit.slice(1)}. {term.note}. {price !== from && <button onClick={() => setPrice(from)} className="text-sky-300 hover:underline">Reset</button>}</p>}
          {term.kind === "mp" && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={full} onChange={(e) => setFull(e.target.checked)} className="accent-sky-500" /> New magnet plant at full output</label>}
          <p className="mt-3 text-lg font-semibold" aria-live="polite">{now.big}</p>
          <p className="text-sm text-gray-300">{now.text}</p>
        </div>
        <div>
          <div className="text-xs text-gray-400">{axis}</div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${axis} at different prices`}>
            {grid.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#6b7280" : "#1f2937"} /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#9ca3af">{v}</text></g>)}
            {ticks.map((v) => <text key={v} x={x(v)} y={H - 18} textAnchor={v === term.max ? "end" : "middle"} fontSize="11" fill="#9ca3af">{num(v)}</text>)}
            <text x={(L + W - R) / 2} y={H - 3} textAnchor="middle" fontSize="11" fill="#9ca3af">{term.label}, {term.unit}</text>
            {term.kind === "sicomines" && <path d={`${path("v")}${[...known].reverse().map((p) => `L${x(p.x).toFixed(1)},${y(p.high).toFixed(1)}`).join("")}Z`} fill="#338ced" opacity="0.25" />}
            <path d={path("v")} fill="none" stroke="#338ced" strokeWidth="2" />
            {term.kind === "sicomines" && <><path d={path("high")} fill="none" stroke="#338ced" strokeWidth="2" /><text x={x(10200)} y={y(275)} textAnchor="middle" fontSize="11" fill="#d1d5db">sources differ</text></>}
            {term.kind === "serra-verde" && <text x={x(155)} y={y(110) + 4} textAnchor="middle" fontSize="11" fill="#d1d5db">split of the gain not found</text>}
            <line x1={x(price)} x2={x(price)} y1={T} y2={H - B} stroke="#9ca3af" strokeDasharray="3 3" />
            {(term.kind !== "serra-verde" || price <= 110) && <circle cx={x(price)} cy={y(now.v)} r="5" fill="#338ced" stroke="#111827" strokeWidth="2" />}
          </svg>
        </div>
      </div>
    </div>
  );
}

const Reply = ({ a }: { a: Answer }) => <><p className="text-base font-semibold">{a.short}</p><p className="mt-1 text-sm text-gray-200">{a.detail}</p>{a.ref && <p className="mt-1 text-xs text-gray-400">{a.ref}</p>}</>;

function DealView({ d, data, failed, close }: { d: Deal; data: Data | null; failed: boolean; close: () => void }) {
  const b = BASIS[d.basis];
  return (
    <div className="space-y-4">
      <div className={box}>
        <button onClick={close} className="mb-2 text-sm text-sky-300 hover:underline">← All deals</button>
        <h2 className="text-xl font-semibold">{d.name}</h2>
        <p className="text-sm text-gray-400">{d.minerals} · signed {day(d.signed)} · {d.status}</p>
        <p className="mt-1 max-w-3xl text-sm text-gray-200">{d.what}</p>
        <p className="mt-2 text-xs text-gray-400"><span aria-hidden>{b.mark}</span> {b.short}: {b.long}</p>
        {d.warning && <p className="mt-2 max-w-3xl rounded border border-amber-700 bg-amber-950/30 px-2 py-1 text-sm text-amber-100">{d.warning}</p>}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {QUESTIONS.map(([key, question, why]) => (
          <div key={key} className={box}>
            <h3 className="mb-1 text-xs text-gray-400" title={why}>{question}</h3>
            <Reply a={d[key]} />
            {key === "other" && data && d.shares.length > 0 && (
              <ul className="mt-2 space-y-0.5 border-t border-gray-800 pt-2 text-xs text-gray-300">
                {d.shares.map((s) => { const o = data.output[`${s.commodity}|${s.stage}`], v = o && share(o.t[s.country], o.t.World); return <li key={s.commodity + s.stage + s.country}>{nameOf(s.country)}: {v === null || v === undefined ? "no figure for" : <b>{pct(v)}</b>}{v === null || v === undefined ? " " : " of "}world {s.commodity.toLowerCase()} {s.stage === "mine" ? "mined" : "refined"}{o ? `, ${o.year}` : ""}</li>; })}
                {(d.imports ?? []).map((i) => { const m = data.imports[`${i.commodity}|${i.form}`]; return m && <li key={i.commodity}>US imports of {i.label}, {m.period}: {m.from.filter((f) => f.country !== "Other countries").map((f) => `${f.country} ${f.share}%`).join(", ")}</li>; })}
              </ul>
            )}
          </div>
        ))}
        <div className={box}>
          <h3 className="mb-1 text-xs text-gray-400">What has happened since?</h3>
          <ul className="space-y-1.5 text-sm text-gray-200">{d.since.map((s) => <li key={s.date}><b className="whitespace-nowrap">{day(s.date)}</b>{s.weak && <span className="text-gray-400" title="One source, or a claim by one side"> *</span>}: {s.text}</li>)}</ul>
          {d.since.some((s) => s.weak) && <p className="mt-1 text-xs text-gray-400">* One source, or a claim by one side.</p>}
        </div>
      </div>
      {!data && !failed && <p className="text-sm text-gray-400">Loading output and price figures…</p>}
      {d.term && data && <PriceTerm term={d.term} start={data.prices[d.term.series]} />}
      <div className="grid gap-3 md:grid-cols-2">
        <div className={`${box} text-sm`}><h3 className="font-medium">What we could not find</h3><ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-300">{d.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
        <div className={`${box} text-sm`}><h3 className="font-medium">Sources</h3><ul className="mt-1 list-disc space-y-0.5 pl-5">{d.sources.map((s) => <li key={s.label}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">{s.label}</a> : s.label}</li>)}</ul></div>
      </div>
    </div>
  );
}

export function DealsApp() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState<string | null>(null), [id, setId] = useState("");
  useEffect(() => {
    fetch("/api/deals").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("The output and price data could not be loaded. The deals themselves are still shown."));
    const read = () => { setId(window.location.hash.slice(1)); window.scrollTo(0, 0); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const open = (x: string) => { window.location.hash = x; }, chosen = DEALS.find((d) => d.id === id);
  const download = () => {
    const csv = csvWithCredits(["Deal", "Signed", "Status", "Minerals", "Read from", ...QUESTIONS.flatMap(([, q]) => [q, "Detail", "Where in the text"]), "Since then", "Not found", "Sources"],
      DEALS.map((d) => [d.name, d.signed, d.status, d.minerals, BASIS[d.basis].short, ...QUESTIONS.flatMap(([k]) => [d[k].short, d[k].detail, d[k].ref]), d.since.map((s) => `${s.date}: ${s.text}`).join(" "), d.missing.join("; "), d.sources.map((s) => s.url ?? s.label).join("; ")]), ["Deal terms: the sources named in each row, in our own words. Not legal advice."]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "deal_check.csv";
    a.click();
  };
  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Deal check</h1>
        <p className="text-xs text-gray-400">In a minerals deal, who has to act first, and what protects them if the other side doesn&apos;t follow?</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/price-war" className="text-sky-300 hover:underline">Price-war test</Link><Link href="/tools/restrictions" className="text-sky-300 hover:underline">Restriction history</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        {!chosen && (
          <details className={`${box} text-xs text-gray-300`}>
            <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {QUESTIONS.map(([k, question, why]) => <li key={k}><b>{question}</b> {why}</li>)}
              <li><b>The idea behind it</b>: three ideas from the study of bargaining. Going first is risky when the other side can hold back. The side with better alternatives gets better terms. Promises only hold when they can be checked. They decide which questions we ask; nothing here is a calculated verdict.</li>
              <li><b>Only deals with something published.</b> Many are not public: one 2026 study of 114 government minerals agreements knew 54 of them only from secondary reports. Published deals may not be typical.</li>
              <li><b>Counts of promises</b> are our own word counts. They show the balance of the wording, not how much each promise is worth.</li>
              <li><b>Price terms</b> follow the published description of each deal. The contracts use their own price measures, so real payments will differ.</li>
              <li><b>Up to date to late December 2026.</b> Deals change, and later events are added by hand.</li>
              {data && <li><b>Credits</b>: {data.credits.join("; ")}.</li>}
            </ul>
          </details>
        )}
        {chosen ? <DealView key={chosen.id} d={chosen} data={data} failed={!!error} close={() => open("")} /> : (
          <>
            <div className="flex flex-wrap items-start gap-3"><p className="max-w-3xl flex-1 text-sm text-gray-300">{DEALS.length} deals, chosen by hand and read against the same five questions. Pick one for the details and the sources. This is a reading guide, not legal advice, and it gives no overall score.</p>
              <button onClick={download} className="rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Download CSV</button></div>
            <div className={`${box} overflow-x-auto`}>
              <table className="w-full min-w-[1040px] text-sm">
                <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Deal</th>{QUESTIONS.map(([k, question, why]) => <th key={k} className={th} title={why}>{question}</th>)}<th className={th}>Read from</th></tr></thead>
                <tbody>{DEALS.map((d) => (
                  <tr key={d.id} className="border-t border-gray-800 align-top hover:bg-gray-800/30">
                    <td className="py-1.5"><button onClick={() => open(d.id)} className="text-left text-sky-300 hover:underline">{d.name}</button><div className="text-xs text-gray-400">{day(d.signed.slice(0, 7))} · {d.status}</div></td>
                    {QUESTIONS.map(([k]) => <td key={k} className="px-2 py-1.5">{d[k].short}</td>)}
                    <td className="whitespace-nowrap px-2 py-1.5 text-gray-300" title={BASIS[d.basis].long}><span aria-hidden>{BASIS[d.basis].mark}</span> {BASIS[d.basis].short}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
