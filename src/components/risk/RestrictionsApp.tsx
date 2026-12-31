"use client";

import { WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { csvWithCredits } from "@/lib/csv";
import { BAND, baseLevel, CASES, indexed, othersIndex, priceResult, supplyResult, timeOf, yearBefore, type Case, type Output, type Point, type PriceResult, type Series, type SupplyResult } from "@/lib/restrictions";

// Restriction history (/tools/restrictions): hand-picked past export restrictions, what the price did next, who filled the gap and whether it lasted.
// Cases and arithmetic in src/lib/restrictions.ts.

type Data = { prices: Record<string, Series>; output: Record<string, Output>; metals: string[]; credits: string[] };
type Row = { c: Case; series: Series | null; metals: Series[]; output: Output | undefined; price: PriceResult | null; supply: SupplyResult | null };
type Line = { name: string; color: string; points: Point[]; dash?: string };

// Line colours checked for colour blindness on this background (dataviz reference method); every line is also named at its end.
const COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05"], OTHERS = "#9ca3af";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const when = (t: number, monthly: boolean) => { const m = Math.round(t * 12); return monthly ? `${MONTHS[m % 12]} ${Math.floor(m / 12)}` : `${Math.round(t)}`; };
const day = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
const pct = (v: number) => { const r = Math.round(v); return r === 0 ? "0%" : `${r > 0 ? "+" : "−"}${Math.abs(r)}%`; };
const plain = (v: number) => `${Math.abs(Math.round(v))}%`;
const amount = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)} Mt` : v >= 10000 ? `${Math.round(v / 1000)} kt` : v >= 1000 ? `${(v / 1000).toFixed(1)} kt` : `${Math.round(v)} t`);
const priceNum = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2));
const nameOf = (c: string) => (c === "Congo (Kinshasa)" ? "DR Congo" : c === "Burma" ? "Myanmar" : c === "Korea, Republic of" ? "South Korea" : c);
const box = "rounded border border-gray-800 bg-gray-900/50 p-3", th = "px-2 py-1 text-left font-medium";

const priceWord = (p: PriceResult | null) => (!p ? "No price held" : p.kind === "up" ? `▲ Rose ${plain(p.peak.v)}` : p.kind === "faded" ? `▲ Rose ${plain(p.peak.v)}, then faded` : p.kind === "fell" ? `▼ Fell ${plain(p.last.v)}` : `● Little change (${pct(p.last.v)})`);
const lastedWord = (r: Row) => (!r.price ? "–" : r.price.kind === "faded" ? `Until ${when(r.price.back!, r.series!.monthly)}` : r.price.kind === "up" ? `Still higher in ${when(r.price.last.t, r.series!.monthly)}` : "No rise");
const ownWord = (s: SupplyResult | null) => (s ? `${amount(s.own.base)} → ${amount(s.own.last)}` : "Not published");
const filledWord = (s: SupplyResult | null) => (!s || s.late ? "–" : s.filled === null ? "Output did not drop" : s.filled <= 0 ? "None" : s.filled >= 1 ? "All of it" : `${Math.round(100 * s.filled)}%`);

function Chart({ lines, marks, from, to, monthly, fmt, zero, label }: { lines: Line[]; marks: { t: number; text: string }[]; from: number; to: number; monthly: boolean; fmt: (v: number) => string; zero: boolean; label: string }) {
  const ref = useRef<SVGSVGElement>(null), [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 270, L = 52, R = 104, T = 40, B = 26;
  const shown = lines.map((l) => ({ ...l, points: l.points.filter((p) => p.t >= from - 1e-6 && p.t <= to + 1e-6) })).filter((l) => l.points.length);
  const values = shown.flatMap((l) => l.points.map((p) => p.v));
  if (!values.length) return null;
  const top = Math.max(...values), low = zero ? 0 : Math.min(...values), step = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10((top - low || 1) / 4))).find((k) => (top - low) / k <= 5) ?? top;
  const y0 = Math.floor(low / step) * step, y1 = Math.ceil(top / step) * step, x = (t: number) => L + ((t - from) / (to - from || 1)) * (W - L - R), y = (v: number) => T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - T - B);
  const ticks = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => y0 + i * step), years = Array.from({ length: Math.floor(to + 1e-6) - Math.ceil(from - 1e-6) + 1 }, (_, i) => Math.ceil(from - 1e-6) + i), every = Math.ceil(years.length / 10);
  const steps = [...new Set(shown.flatMap((l) => l.points.map((p) => Math.round(p.t * 12))))].sort((a, b) => a - b);
  const ends = shown.map((l) => ({ name: l.name, x: x(l.points[l.points.length - 1].t), y: y(l.points[l.points.length - 1].v) })).sort((a, b) => a.y - b.y);
  ends.forEach((e, i) => { if (i && e.y - ends[i - 1].y < 12) e.y = ends[i - 1].y + 12; });
  for (let i = ends.length - 1, floor = H - B; i >= 0; i--, floor -= 12) ends[i].y = Math.min(ends[i].y, floor);
  const at = (l: Line) => (hover === null ? undefined : l.points.find((p) => Math.round(p.t * 12) === hover));
  // A yearly average stands for the whole year, so its point marks mid-year and dates move with it.
  const inRange = marks.map((m) => (monthly ? m : { ...m, t: m.t - 0.5 })).filter((m) => m.t >= from && m.t <= to);
  return (
    <div className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => { const b = ref.current!.getBoundingClientRect(), t = 12 * (from + (((e.clientX - b.left) / b.width) * W - L) / (W - L - R) * (to - from)); setHover(steps.reduce((a, s) => (Math.abs(s - t) < Math.abs(a - t) ? s : a), steps[0])); }}>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#374151" strokeWidth={0.5} /><text x={L - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#9ca3af">{fmt(t)}</text></g>)}
        {years.map((v, i) => (i % every ? null : <text key={v} x={x(v)} y={H - 8} textAnchor="middle" fontSize={10} fill="#9ca3af">{v}</text>))}
        {inRange.map((m, i) => { const right = x(m.t) > W - R - 150; return <g key={m.text}><line x1={x(m.t)} x2={x(m.t)} y1={10 + 11 * (i % 3)} y2={H - B} stroke="#d1d5db" strokeWidth={1} strokeDasharray="3 3" /><text x={x(m.t) + (right ? -4 : 4)} y={14 + 11 * (i % 3)} textAnchor={right ? "end" : "start"} fontSize={10} fill="#e5e7eb">{m.text}</text></g>; })}
        {shown.map((l) => <path key={l.name} d={l.points.map((p, i) => `${i ? "L" : "M"}${x(p.t)},${y(p.v)}`).join("")} fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.dash} strokeLinejoin="round" />)}
        {shown.map((l) => (monthly ? null : l.points.map((p) => <circle key={`${l.name}${p.t}`} cx={x(p.t)} cy={y(p.v)} r={3.5} fill={l.color} stroke="#030712" strokeWidth={1.5} />)))}
        {hover !== null && <line x1={x(hover / 12)} x2={x(hover / 12)} y1={T} y2={H - B} stroke="#6b7280" />}
        {shown.map((l) => { const p = at(l); return p && <circle key={l.name} cx={x(p.t)} cy={y(p.v)} r={4.5} fill={l.color} stroke="#030712" strokeWidth={1.5} />; })}
        {ends.map((e) => <text key={e.name} x={e.x + 8} y={e.y + 3} fontSize={10} fill="#d1d5db">{e.name}</text>)}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-8 z-10 rounded border border-gray-700 bg-gray-950/95 px-2 py-1 text-xs" style={x(hover / 12) < W / 2 ? { right: "18%" } : { left: "9%" }}>
          <div className="font-medium">{when(hover / 12, monthly)}</div>
          {shown.map((l) => { const p = at(l); return p && <div key={l.name} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3" style={{ background: l.color }} />{l.name}: {fmt(p.v)}</div>; })}
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-gray-300">{shown.map((l) => <span key={l.name} className="flex items-center gap-1.5"><svg width="16" height="4" aria-hidden><line x1="0" x2="16" y1="2" y2="2" stroke={l.color} strokeWidth="2" strokeDasharray={l.dash} /></svg>{l.name}</span>)}</div>
    </div>
  );
}
function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return <div className={box}><div className="text-xs text-gray-400">{label}</div><div className="text-lg font-semibold">{value}</div><div className="text-xs text-gray-400">{note}</div></div>;
}

function CaseView({ r, close }: { r: Row; close: () => void }) {
  const { c, series, metals, price, supply, output } = r, monthly = series?.monthly ?? false;
  const marks = [{ t: timeOf(c.start), text: c.kind === "Export quota" ? "Quota cut" : c.kind === "Export ban" ? "Ban starts" : c.kind === "Export licences" ? "Licences start" : "Exports stop" }, ...c.changes.map((x) => ({ t: timeOf(x.date), text: x.text }))];
  if (c.announced.slice(0, 7) !== c.start.slice(0, 7)) marks.unshift({ t: timeOf(c.announced), text: "Announced" });
  const line = series ? indexed(series, c.announced) : [], end = line.length ? line[line.length - 1].t : 0, begin = Math.max(line[0]?.t ?? 0, yearBefore(c.announced) - 2);
  const priceTo = Math.min(end, begin + (monthly ? 5 : 12)), others = othersIndex(metals, c.announced, monthly);
  const who = supply ? [c.producer, ...supply.gainers.map((g) => g.country)] : [], first = supply ? Math.max(2008, supply.base - 4) : 0;
  const lines = who.map((n, i) => ({ name: nameOf(n), color: COLORS[i], points: output![n] })), years = supply ? output!.World.map((p) => p.t).filter((t) => t >= first) : [];
  return (
    <div className="space-y-4">
      <div className={box}>
        <button onClick={close} className="mb-2 text-sm text-sky-300 hover:underline">← All cases</button>
        <h2 className="text-xl font-semibold">{c.country}: {c.mineral.toLowerCase()} <span className="text-base font-normal text-gray-400">{c.kind.toLowerCase()}, {c.start.slice(0, 4)}</span></h2>
        <p className="mt-1 max-w-3xl text-sm text-gray-200">{c.what}</p>
        <p className="mt-1 max-w-3xl text-sm text-gray-200">{c.note}</p>
        {c.warning && <p className="mt-2 max-w-3xl rounded border border-amber-700 bg-amber-950/30 px-2 py-1 text-sm text-amber-100">{c.warning}</p>}
        {!c.old && <p className="mt-2 text-xs text-gray-400">Too early to judge: new mines take years, so little of the response will show yet.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="What happened to the price?" value={priceWord(price)} note={price ? `${price.peak.v > BAND ? "peak in" : "by"} ${when(price.peak.t, monthly)}; before: ${priceNum(price.base)}${price.others === null ? "" : `; other metals ${pct(price.others)} at that time`}` : "We have no suitable price series for this mineral at that time"} />
        <Tile label="Did a rise last?" value={lastedWord(r)} note={price?.kind === "faded" ? `when it was back within a tenth of the level before${price.half !== null && price.half < price.back! ? `; half the rise had gone by ${when(price.half, monthly)}` : ""}` : price ? `price ${pct(price.last.v)} against the level before in ${when(price.last.t, monthly)}` : "–"} />
        <Tile label={supply?.filled == null ? "Who else grew most?" : "Who added the most?"} value={supply ? supply.gainers.map((g) => nameOf(g.country)).join(", ") || "No clear gainer" : "Not known"} note={supply ? `biggest rises in output by ${Math.min(supply.base + 3, supply.last)}, against ${supply.base}${supply.late ? ", the first year we hold" : ""}` : "no output by country for these years"} />
        <Tile label="How much of the lost output was replaced?" value={filledWord(supply)} note={!supply || supply.late ? "we hold no output by country from before the restriction" : supply.filled === null ? `${c.country} mined ${ownWord(supply)} (${supply.base} to ${supply.last})` : `at ${c.country}'s lowest point, ${supply.own.low.t}${supply.worldBack ? `; world output was back in ${supply.worldBack}` : ""}`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={box}>
          <div className="text-sm font-medium">Price, with the level before the news as 100</div>
          <p className="mb-1 text-xs text-gray-400">{series ? `${c.priceLabel}. ${monthly ? "Monthly; “before” is six months ending a month ahead of the news." : `Yearly averages, which hide short spikes; “before” is ${yearBefore(c.announced)}.`}` : "No suitable price series held."}</p>
          {series && <Chart lines={[{ name: c.mineral.replace(" ore", ""), color: COLORS[0], points: line }, { name: "Other metals", color: OTHERS, points: others, dash: "5 3" }]} marks={marks} from={begin} to={priceTo} monthly={monthly} fmt={(v) => `${Math.round(v)}`} zero={false} label={`${c.mineral} price index before and after the restriction`} />}
        </div>
        <div className={box}>
          <div className="text-sm font-medium">{c.commodity === "Gallium" || c.commodity === "Bismuth" || c.commodity === "Germanium" ? "Refinery" : "Mine"} output: {c.country} and the biggest gainers</div>
          <p className="mb-1 text-xs text-gray-400">{supply ? "Tonnes a year, USGS. Output is not the same as exports: a country can keep mining while it holds material back." : "USGS does not publish output by country for these years."}</p>
          {supply && <Chart lines={lines} marks={marks} from={Math.max(first, Math.min(...years))} to={Math.max(...years)} monthly={false} fmt={amount} zero label={`Output of ${who.map(nameOf).join(", ")}`} />}
        </div>
      </div>
      <details className={`${box} text-xs`}>
        <summary className="cursor-pointer text-sm text-gray-200">Figures</summary>
        <div className="mt-2 grid gap-4 lg:grid-cols-2">
          {series && <div className="max-h-80 overflow-auto"><table className="w-full tabular-nums"><thead className="text-gray-400"><tr><th className="text-left font-medium">Date</th><th className="text-right font-medium">Price</th><th className="text-right font-medium">Index</th><th className="text-right font-medium">Other metals</th></tr></thead>
            <tbody>{line.filter((p) => p.t >= begin - 1e-6 && p.t <= priceTo + 1e-6).map((p) => { const o = others.find((x) => Math.abs(x.t - p.t) < 1e-6); return <tr key={p.t} className="border-t border-gray-800"><td>{when(p.t, monthly)}</td><td className="text-right">{priceNum((p.v / 100) * baseLevel(series, c.announced)!)}</td><td className="text-right">{Math.round(p.v)}</td><td className="text-right">{o ? Math.round(o.v) : "–"}</td></tr>; })}</tbody></table></div>}
          {supply && <div className="max-h-80 overflow-auto"><table className="w-full tabular-nums"><thead className="text-gray-400"><tr><th className="text-left font-medium">Year</th>{[...who, "World"].map((n) => <th key={n} className="text-right font-medium">{nameOf(n)}</th>)}</tr></thead>
            <tbody>{years.map((t) => <tr key={t} className="border-t border-gray-800"><td>{t}</td>{[...who, "World"].map((n) => { const p = output![n].find((x) => x.t === t); return <td key={n} className="text-right">{p ? amount(p.v) : "–"}</td>; })}</tr>)}</tbody></table></div>}
        </div>
      </details>
      <div className={`${box} text-xs text-gray-300`}>
        <div className="mb-1 text-sm font-medium text-gray-100">Dates and sources</div>
        <p>{c.announced === c.start ? "" : `Announced ${day(c.announced)}. `}{c.id === "china-rare-earths-2010" ? "In force from about mid-2010" : `In force ${day(c.start)}`}.{c.changes.map((x) => ` ${x.text}: ${day(x.date)}.`).join("")}</p>
        <p className="mt-1">{c.confirmed ? "The main dates were read on an official text or trade-tracker page." : "At least one main date comes from news reports or search results and has not been checked against the official text."}</p>
        <ul className="mt-1 list-disc pl-5">{c.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">{s.label}</a></li>)}</ul>
      </div>
    </div>
  );
}

function CaseTable({ rows, open }: { rows: Row[]; open: (id: string) => void }) {
  return (
    <table className="w-full min-w-[960px] text-sm">
      <thead className="text-xs text-gray-400"><tr><th className="py-1 text-left font-medium">Restriction</th><th className={th}>Started</th><th className={th}>Price afterwards</th><th className={th} title="Average change in the other main traded metals at the same moment">Other metals then</th><th className={th}>Did a rise last?</th><th className={th}>Restricting country&apos;s output</th><th className={th} title="At the restricting country's lowest output within three years">Lost output replaced</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.c.id} className="border-t border-gray-800 hover:bg-gray-800/30">
          <td className="py-1.5"><button onClick={() => open(r.c.id)} className="text-left text-sky-300 hover:underline">{r.c.country}: {r.c.mineral.toLowerCase()}</button><div className="text-xs text-gray-400">{r.c.kind}</div></td>
          <td className="whitespace-nowrap px-2">{MONTHS[+r.c.start.slice(5, 7) - 1]} {r.c.start.slice(0, 4)}{!r.c.confirmed && <span className="text-gray-400" title="This date has not been checked against the official text"> *</span>}{r.c.announced.slice(0, 7) !== r.c.start.slice(0, 7) && <div className="text-xs text-gray-400">announced {MONTHS[+r.c.announced.slice(5, 7) - 1]} {r.c.announced.slice(0, 4)}</div>}</td>
          <td className="px-2">{priceWord(r.price)}</td><td className="px-2 tabular-nums">{r.price && r.price.others !== null ? pct(r.price.others) : "–"}</td><td className="px-2">{lastedWord(r)}{r.price?.kind === "faded" && r.price.half !== null && r.price.half < r.price.back! && <div className="text-xs text-gray-400">half gone by {when(r.price.half, r.series!.monthly)}</div>}</td>
          <td className="px-2 tabular-nums">{ownWord(r.supply)}{r.supply && <div className="text-xs text-gray-400">{r.supply.base} to {r.supply.last}{r.supply.late ? ", none held earlier" : ""}</div>}</td><td className="px-2">{filledWord(r.supply)}</td>
        </tr>
      ))}</tbody>
    </table>
  );
}

export function RestrictionsApp() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState<string | null>(null), [id, setId] = useState("");
  useEffect(() => {
    fetch("/api/restrictions").then((r) => r.json()).then((j) => (j.error ? setError(j.error) : setData(j))).catch(() => setError("Could not load the data. Please reload the page."));
    const read = () => { setId(window.location.hash.slice(1)); window.scrollTo(0, 0); };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const rows = useMemo<Row[]>(() => (!data ? [] : CASES.map((c) => {
    const series = (c.series && data.prices[c.series]) || null, metals = data.metals.filter((m) => m !== c.series).flatMap((m) => data.prices[m] ?? []), output = data.output[c.commodity];
    return { c, series, metals, output, price: priceResult(series, metals, c.announced), supply: supplyResult(output, c.producer, c.start) };
  })), [data]);
  const open = (x: string) => { window.location.hash = x; }, chosen = rows.find((r) => r.c.id === id);
  const download = () => {
    const csv = csvWithCredits(["Country", "Mineral", "Restriction", "Announced", "In force", "Dates checked on official or tracker page", "Old enough to judge", "Price", "Level before", "Peak of first rise, or latest change (%)", "When", "Other metals then (%)", "Latest change (%)", "Latest date", "Half the rise gone by", "Back near old level", "Output base year", "Output before (t)", "Output latest (t)", "Latest year", "Share of lost output replaced", "Biggest gainers", "Source"],
      rows.map(({ c, series, price: p, supply: s }) => { const m = series?.monthly ?? false; return [c.country, c.mineral, c.kind, c.announced, c.start, c.confirmed ? "yes" : "no", c.old ? "yes" : "no", c.priceLabel || null, p && priceNum(p.base), p && Math.round(p.peak.v), p && when(p.peak.t, m), p?.others == null ? null : Math.round(p.others), p && Math.round(p.last.v), p && when(p.last.t, m), p?.half ? when(p.half, m) : null, p?.back ? when(p.back, m) : null, s?.base, s?.own.base, s?.own.last, s?.last, s ? filledWord(s) : null, s?.gainers.map((g) => nameOf(g.country)).join("; "), c.sources[0].url]; }), data?.credits ?? []);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "restriction_history.csv";
    a.click();
  };
  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/tools/risk" className="text-sm text-gray-400 hover:text-gray-200">← Supply risk</Link>
        <h1 className="text-lg font-semibold">Restriction history</h1>
        <p className="text-xs text-gray-400">When a country restricted exports before, what happened to the price, who filled the gap, and did it last?</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/price-war" className="text-sky-300 hover:underline">Price-war test</Link><Link href="/tools/deals" className="text-sky-300 hover:underline">Deal check</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-7xl space-y-4 p-4">
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        {!chosen && (
          <details className={`${box} text-xs text-gray-300`}>
            <summary className="cursor-pointer text-sm text-gray-200">How it works, and what it can&apos;t tell you</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li><b>Price afterwards</b>: the top of the first price rise that starts within three years of the announcement, against the level before it. Later, separate rises are not counted. &ldquo;Before&rdquo; is the last full year or, for nickel, which has monthly prices, six months ending a month ahead of the news. Moves under {BAND}% count as little change. If the price did not rise, the latest change is shown.</li>
              <li><b>Other metals</b>: the average change in aluminium, copper, lead, nickel, tin and zinc at the same moment, leaving out the restricted metal. If they rose as much, the restriction is probably not the main reason.</li>
              <li><b>Did a rise last?</b> gives the first date the price was back within {BAND}% of its old level, and when half the rise had gone if that was sooner. It may rise again later for other reasons.</li>
              <li><b>Lost output replaced</b>: extra output from all other countries, as a share of what the restricting country lost, at its lowest point within three years. Some of that growth would have happened anyway.</li>
              <li><b>Output is not exports.</b> A country can keep mining while it holds material back, so a restriction may not show in these figures.</li>
              <li><b>Prices</b> for minor metals are yearly US averages, which hide short spikes; 2025 is a USGS estimate. Prices inside and outside China can differ widely.</li>
              <li><b>Left out</b>: China&apos;s 2025 indium rule, which covers certain compounds and not the metal, and its 2025 heavy rare-earth rule, because the price we hold appears to follow the market inside China.</li>
              <li><b>The idea behind it</b>: work on export controls suggests that short restrictions raise prices and then strand rival investors, while lasting ones bring new supply. None of the older cases here fits that neatly, so the page shows what happened rather than a verdict.</li>
              {data && <li><b>Credits</b>: {data.credits.join("; ")}.</li>}
            </ul>
          </details>
        )}
        {!data && !error && <WorkingPanel label="Loading the cases" />}
        {chosen && <CaseView key={chosen.c.id} r={chosen} close={() => open("")} />}
        {data && !chosen && (
          <>
            <div className="flex flex-wrap items-start gap-3"><p className="max-w-3xl flex-1 text-sm text-gray-300">{CASES.length} export restrictions since 2010, chosen by hand. They show what can happen, not what will: with so few cases, and other events moving prices too, they cannot prove a rule. Pick one to see its charts.</p>
              <button onClick={download} className="rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Download CSV</button></div>
            <div className={`${box} overflow-x-auto`}><h2 className="text-sm font-medium">Old enough to judge</h2><CaseTable rows={rows.filter((r) => r.c.old)} open={open} /></div>
            <div className={`${box} overflow-x-auto`}><h2 className="text-sm font-medium">Too early to judge</h2><p className="text-xs text-gray-400">Most prices have reacted, but new mines take years.</p><CaseTable rows={rows.filter((r) => !r.c.old)} open={open} /></div>
            <p className="text-xs text-gray-400">* Date from news reports or search results, not yet checked against the official text.</p>
          </>
        )}
      </main>
    </div>
  );
}
