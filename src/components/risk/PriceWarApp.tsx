"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Num } from "@/components/risk/Num";
import { csvWithCredits } from "@/lib/csv";
import { breakEven, breakEvenRange, confidenceNeeded, infoOf, PRODUCTS, startPrices, stateAt, summarise, valueAt, type Confidence, type Excluded, type Product, type Project, type State } from "@/lib/pricewar";

// Price-war test (/tools/price-war): which copper, lithium and graphite projects still earn their study's required return at a market price the reader picks,
// which ones a guaranteed price would save, and how sure a developer must be that the guarantee will be honoured. Arithmetic in src/lib/pricewar.ts.

type Data = { projects: Project[]; excluded: Excluded[]; recent: Partial<Record<Product, { price: number; label: string }>>; credits: string[] };
// Status colours (dataviz reference palette); always shown with a symbol and a word.
const STATE: Record<State, { color: string; mark: string; word: string; long: string }> = {
  above: { color: "#0aac23", mark: "▲", word: "Above water", long: "earns the study's required return" },
  close: { color: "#fbb315", mark: "◆", word: "Too close to call", long: "the price is inside the break-even range" },
  under: { color: "#dc3c3d", mark: "▼", word: "Under water", long: "misses the study's required return" },
};
const money = (x: number) => { const a = Math.abs(x), s = x < 0 ? "−" : ""; return a >= 1000 ? `${s}US$${(a / 1000).toFixed(1)}bn` : `${s}US$${a >= 10 ? Math.round(a) : a.toFixed(1)}M`; };
const priceNum = (p: Product, v: number) => (p === "copper" ? v.toFixed(2) : (v >= 5000 ? Math.round(v / 100) * 100 : Math.round(v / 10) * 10).toLocaleString("en-US"));
const outputText = (x: Project) => (x.product === "copper" ? `${Math.round(x.output / 2.20462).toLocaleString("en-US")} kt of copper` : `${(x.output * 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} kt`);
const confidenceText = (c: Confidence, s: State) => (c.kind === "none" ? (s === "close" ? "Little or none" : "Not needed") : c.kind === "never" ? "Guarantee too low" : `${Math.round(c.value * 100)}%`);
const box = "rounded border border-gray-800 bg-gray-900/50 p-3";

function StateTag({ s }: { s: State }) {
  return <span className="whitespace-nowrap text-xs" title={STATE[s].long}><span aria-hidden style={{ color: STATE[s].color }}>{STATE[s].mark}</span> {STATE[s].word}</span>;
}
/** One project on the shared price scale: break-even dot and range, with the market and guaranteed prices as lines. */
function PriceStrip({ x, market, guarantee, max }: { x: Project; market: number; guarantee: number; max: number }) {
  const at = (v: number) => `${(100 * Math.min(max, Math.max(0, v))) / max}%`, [lo, hi] = breakEvenRange(x), be = breakEven(x);
  const tip = `Break-even about ${priceNum(x.product, be)} (${priceNum(x.product, lo)} to ${priceNum(x.product, hi)}); study price ${priceNum(x.product, x.price)} ${infoOf(x.product).unit}`;
  return (
    <div className="relative h-6 w-full min-w-40" title={tip} role="img" aria-label={tip}>
      <div className="absolute inset-x-0 top-1/2 h-px bg-gray-800" />
      <div className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-gray-400" style={{ left: at(lo), width: `calc(${at(hi)} - ${at(lo)})` }} />
      <div className="absolute inset-y-0 w-0.5 bg-gray-100" style={{ left: at(market) }} />
      {guarantee > market && <div className="absolute inset-y-0 border-l-2 border-dashed border-sky-400" style={{ left: at(guarantee) }} />}
      <div className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-gray-950" style={{ left: at(be), background: STATE[stateAt(x, market)].color }} />
    </div>
  );
}
function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className={box}><div className="text-xs text-gray-400">{label}</div><div className="text-2xl font-semibold">{value}</div><div className="text-xs text-gray-400">{note}</div></div>;
}
function Details({ x, market, guarantee }: { x: Project; market: number; guarantee: number }) {
  const u = infoOf(x.product).unit, f = (v: number) => `${priceNum(x.product, v)} ${u}`, low = valueAt(x, market), high = valueAt(x, Math.max(market, guarantee)), c = confidenceNeeded(x, market, guarantee);
  const capped = x.capex !== null && low === -x.capex;
  return (
    <div className="grid gap-3 p-2 text-xs text-gray-300 md:grid-cols-2">
      <div>
        <div className="mb-1 font-medium text-gray-100">What the study says</div>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>{x.url && /^https?:/.test(x.url) ? <a href={x.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">{x.title ?? "Study"}</a> : x.title ?? "Study"}</li>
          <li>Value after tax {money(x.npv)} at a {x.rate}% discount rate{x.irr ? `, return ${x.irr.replace(" %", "%")} a year` : ""}, assuming {f(x.price)}</li>
          <li>{outputText(x)} a year for {x.life} years{x.capex !== null ? `; ${money(x.capex)} to build` : ""}{x.cost !== null ? `; running cost ${f(x.cost)}` : ""}</li>
        </ul>
      </div>
      <div>
        <div className="mb-1 font-medium text-gray-100">The developer&apos;s choice at these prices</div>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>Build, and the buyer honours the guarantee: <b>{money(high)}</b></li>
          <li>Build, and the buyer walks away: <b>{money(low)}</b>{capped ? " (the whole cost of building; losses are not counted beyond that)" : ""}</li>
          <li>Don&apos;t build: <b>zero</b></li>
          <li>{c.kind === "none" ? stateAt(x, market) === "close" ? "On our best estimate building just about pays without the guarantee, but it is too close to call." : "Building pays even without the guarantee." : c.kind === "never" ? "Even with the guarantee, building does not pay." : <>Building pays only if the developer is at least <b>{Math.round(c.value * 100)}%</b> sure the buyer will stick to the deal.</>}</li>
          <li>{x.own ? "Break-even uses the study's own test at another price, extended in a straight line." : "Break-even is estimated from the study's price, output, life and discount rate."}</li>
        </ul>
      </div>
    </div>
  );
}

export function PriceWarApp() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<Product>("carbonate"), [set, setSet] = useState<Partial<Record<Product, { market: number; guarantee: number }>>>({}), [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    fetch("/api/price-war").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Could not load the project data. Please reload the page."));
  }, []);
  const info = infoOf(product), recent = data?.recent[product];
  const all = useMemo(() => (data?.projects ?? []).filter((x) => x.product === product).sort((a, b) => breakEven(a) - breakEven(b)), [data, product]);
  const start = useMemo(() => startPrices(all, product, recent?.price ?? null), [all, product, recent]);
  const { market, guarantee } = set[product] ?? start;
  const change = (p: Partial<{ market: number; guarantee: number }>) => setSet((s) => ({ ...s, [product]: { market, guarantee, ...p } }));
  const rows = all.filter((x) => !x.working), mines = all.filter((x) => x.working);
  const sum = summarise(all, market, guarantee), helps = guarantee > market;
  const max = Math.max(...all.map((x) => Math.max(x.price, breakEvenRange(x)[1])), market, guarantee, 0) * 1.05 || 1;
  const left = (data?.excluded ?? []).filter((x) => x.mineral === info.mineral);
  const carbonate = data?.recent.carbonate, startNote = "The page starts a quarter below the middle price the studies assume";
  const marketNote = recent ? `Latest price we hold: ${priceNum(product, recent.price)} ${info.unit} (${recent.label}). ${start.market < recent.price * 0.98 ? startNote + "." : ""}`
    : `We hold no recent price for this product. ${startNote}, which is probably high${carbonate ? `: lithium carbonate was ${priceNum("carbonate", carbonate.price)} US$/t (${carbonate.label})` : ""}.`;
  const download = () => {
    const csv = csvWithCredits(["Project", "Country", "Study date", "Study price", "Unit", "Break-even", "Break-even low", "Break-even high", `At market ${market}`, "Value at market (US$M)", `At guarantee ${guarantee}`, "Value at guarantee (US$M)", "Confidence needed", "Study"],
      rows.map((x) => { const [lo, hi] = breakEvenRange(x), g = Math.max(market, guarantee), c = confidenceNeeded(x, market, guarantee); return [x.name, x.country, x.date, priceNum(product, x.price), info.unit, priceNum(product, breakEven(x)), priceNum(product, lo), priceNum(product, hi), STATE[stateAt(x, market)].word, Math.round(valueAt(x, market)), STATE[stateAt(x, g)].word, Math.round(valueAt(x, g)), confidenceText(c, stateAt(x, market)), x.url ?? x.title]; }), data?.credits ?? []);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `price_war_${product}.csv`;
    a.click();
  };
  const slider = (key: "market" | "guarantee", label: string, note: string, value: number) => (
    <div className="min-w-64 flex-1">
      <div className="flex items-center gap-2 text-sm"><span className="font-medium">{label}</span><Num key={product} value={value} onChange={(v) => change({ [key]: v })} max={info.max} label={`${label}, ${info.unit}`} width="w-20" /><span className="text-xs text-gray-400">{info.unit}</span></div>
      <input type="range" aria-label={label} min={0} max={Math.max(max, value)} step={info.step} value={value} onChange={(e) => change({ [key]: +e.target.value })} className="mt-1 w-full accent-sky-500" />
      <div className="text-xs text-gray-400">{note}</div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Price-war test</h1>
        <p className="text-xs text-gray-400">If a dominant producer pushes the price down, which projects are still worth building, and what guaranteed price would save the rest?</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/restrictions" className="text-sky-300 hover:underline">Restriction history</Link><Link href="/tools/deals" className="text-sky-300 hover:underline">Deal check</Link><Link href="/tools/capacity-gaps" className="text-sky-300 hover:underline">Capacity gaps</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        <details className={`${box} text-xs text-gray-300`}>
          <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><b>Break-even price</b>: the price at which a project only just earns the return its own study asks for. Below it, the project is <b>under water</b>. That does not mean a mine would close, only that building it no longer meets the target.</li>
            <li><b>Method</b>: each study&apos;s after-tax value is lowered as the price falls, using its yearly output, life and discount rate. About 59% of each lost dollar of sales comes off the value; tax, royalties and the wait before first sales absorb the rest. Where a study gives its running cost, the break-even is never set below that cost plus the cost of building.</li>
            <li><b>How good is it?</b> Seven studies publish their value at two prices or state a break-even. The 59% is the middle of those seven, and six of them fall between 50% and 65%, which sets the range shown. The seventh, Salar de Arizaro, is 93%, so a project can fall outside its range. Those seven projects use their own study&apos;s figures.</li>
            <li><b>Confidence needed</b> is a coordination game from game theory: a developer won&apos;t build without a buyer, and a buyer&apos;s promise is worth little if it can be broken. It compares building with the guarantee honoured, building with the buyer gone, and not building. It covers only the developer&apos;s side; it does not predict what a buyer will do or what secure supply is worth to them.</li>
            <li><b>The guarantee</b> is assumed to last the project&apos;s whole life. Real ones are usually shorter, which would raise the confidence needed. If the buyer leaves, the developer is assumed to get the market price from the start, and to lose at most the initial cost of building.</li>
            <li><b>Prices</b> are held flat for the whole project life, in the study&apos;s own money. By-products such as gold stay at the study&apos;s price. Older studies may understate today&apos;s costs. Spodumene is put on a 6% lithia basis in proportion to grade; graphite projects sell different flake sizes, so one price does not fit them equally well.</li>
            <li>This is a comparison of published studies, not investment advice or a forecast.</li>
            {data && <li><b>Credits</b>: {data.credits.join("; ")}.</li>}
          </ul>
        </details>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {PRODUCTS.map((p) => <button key={p.key} onClick={() => { setProduct(p.key); setOpen(null); }} aria-pressed={p.key === product} className={`rounded border px-3 py-1 ${p.key === product ? "border-sky-600 bg-sky-950/40 text-sky-100" : "border-gray-700 text-gray-300 hover:bg-gray-800"}`}>{p.label}</button>)}
          <button onClick={download} disabled={!data} className="ml-auto rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Download CSV</button>
        </div>
        {!data && !error && <WorkingPanel label="Loading the projects" />}
        {data && (
          <>
            <div className={`${box} flex flex-wrap gap-6`}>
              {slider("market", "Market price", marketNote, market)}
              {slider("guarantee", "Guaranteed price", "What a buyer or government promises to pay for the whole life of the project", guarantee)}
              <button onClick={() => setSet((s) => ({ ...s, [product]: undefined }))} className="self-center rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Start again</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label="Above water at the market price" value={`${sum.market.above} of ${sum.total}`} note={`${sum.market.close} too close to call, ${sum.market.under} under water`} />
              <Tile label="Above water with the guarantee" value={`${sum.guarantee.above} of ${sum.total}`} note={helps ? `${sum.guarantee.close} too close to call, ${sum.guarantee.under} under water` : "The guarantee is not above the market price, so it changes nothing"} />
              <Tile label="Projects the guarantee rescues" value={`${sum.rescued.length}`} note="loss-making at the market price, not at the guarantee (best estimates)" />
              <Tile label="Cost of rescuing them" value={sum.rescued.length ? `${money(sum.cost)} a year` : "–"} note="price gap × yearly output, once all are running" />
            </div>

            <div className={`${box} overflow-x-auto`}>
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-300">
                <span className="text-sm font-medium text-gray-100">Projects not yet producing, lowest break-even price first</span>
                <span className="flex items-center gap-1.5"><span className="inline-block h-3.5 w-0.5 bg-gray-100" />Market price</span>
                <span className="flex items-center gap-1.5"><span className="inline-block h-3.5 border-l-2 border-dashed border-sky-400" />Guaranteed price</span>
                <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-5 bg-gray-400" />Break-even range</span>
              </div>
              <table className="w-full min-w-[980px] text-sm">
                <thead className="text-xs text-gray-400"><tr>
                  <th className="py-1 text-left font-medium">Project</th><th className="px-2 text-right font-medium">Study</th><th className="px-2 text-right font-medium">Study price</th><th className="px-2 text-right font-medium" title="The price at which the project only just earns its study's required return">Break-even</th>
                  <th className="w-1/4 px-3 text-left font-medium">0 to {priceNum(product, max)} {info.unit}</th><th className="px-2 text-left font-medium">At the market price</th><th className="px-2 text-left font-medium">With the guarantee</th><th className="pl-2 text-right font-medium" title="How sure the developer must be that the buyer will honour the guarantee before building makes sense">Confidence needed</th>
                </tr></thead>
                <tbody>{rows.map((x) => (
                  <Fragment key={x.id}>
                    <tr className={`border-t border-gray-800 ${open === x.id ? "bg-gray-800/50" : "hover:bg-gray-800/30"}`}>
                      <td className="max-w-72 py-1"><button onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id} className="text-left hover:underline"><span aria-hidden className="mr-1 text-gray-500">{open === x.id ? "▾" : "▸"}</span>{x.name}</button>{x.country && <span className="ml-1 text-xs text-gray-400">{x.country}</span>}</td>
                      <td className="px-2 text-right tabular-nums">{x.date?.slice(0, 4) ?? "–"}</td>
                      <td className="px-2 text-right tabular-nums">{priceNum(product, x.price)}</td>
                      <td className="px-2 text-right tabular-nums">{priceNum(product, breakEven(x))}</td>
                      <td className="px-3"><PriceStrip x={x} market={market} guarantee={guarantee} max={max} /></td>
                      <td className="px-2"><StateTag s={stateAt(x, market)} /></td>
                      <td className="px-2">{helps ? <StateTag s={stateAt(x, guarantee)} /> : <span className="text-xs text-gray-500">No change</span>}</td>
                      <td className="pl-2 text-right text-xs tabular-nums">{confidenceText(confidenceNeeded(x, market, guarantee), stateAt(x, market))}</td>
                    </tr>
                    {open === x.id && <tr className="bg-gray-800/30"><td colSpan={8}><Details x={x} market={market} guarantee={guarantee} /></td></tr>}
                  </Fragment>
                ))}</tbody>
              </table>
              {!rows.length && <p className="text-sm text-gray-400">No projects with usable figures for this product.</p>}
            </div>

            {mines.length > 0 && (
              <div className={`${box} overflow-x-auto`}>
                <div className="text-sm font-medium">Working mines</div>
                <p className="mb-2 text-xs text-gray-400">Their building cost is already spent, so what matters is whether the price covers running costs. A mine can keep going below the price that would justify building it.</p>
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Mine</th><th className="px-2 text-right font-medium">Study</th><th className="px-2 text-right font-medium">Study price</th><th className="px-2 text-right font-medium">Running cost</th><th className="pl-4 text-left font-medium">At the market price</th></tr></thead>
                  <tbody>{mines.map((x) => (
                    <tr key={x.id} className="border-t border-gray-800">
                      <td className="py-1">{x.name}{x.country && <span className="ml-1 text-xs text-gray-400">{x.country}</span>}</td>
                      <td className="px-2 text-right tabular-nums">{x.date?.slice(0, 4) ?? "–"}</td><td className="px-2 text-right tabular-nums">{priceNum(product, x.price)}</td><td className="px-2 text-right tabular-nums">{x.cost === null ? "–" : priceNum(product, x.cost)}</td>
                      <td className="pl-4 text-xs">{x.cost === null ? "We hold no matching running cost" : market >= x.cost ? "Price covers running cost" : "Price is below running cost"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <details className={`${box} text-xs text-gray-300`}>
              <summary className="cursor-pointer text-sm text-gray-200">{info.mineral} projects left out ({left.length})</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{left.map((x) => <li key={x.id}>{x.name}: {x.reason.charAt(0).toLowerCase() + x.reason.slice(1)}.</li>)}</ul>
            </details>
          </>
        )}
      </main>
    </div>
  );
}
