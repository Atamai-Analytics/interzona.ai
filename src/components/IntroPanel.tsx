"use client";

import { useEffect, useState } from "react";
import type { Coverage } from "@/lib/coverage";
import { IMF_PRICES_ENABLED } from "@/lib/flags";
import { DEMO_CARDS } from "@/lib/demo-cards";
import { FRONT_EXAMPLES } from "@/lib/tools";
import { topCountries } from "@/lib/coverage-map";
import { HomeMap, type CountryRow } from "@/components/HomeMap";
import { ToolList } from "@/components/ToolList";

const n = (v: number) => v.toLocaleString("en-US");
/** 80,132,032 -> "about 80 million"; 2,535,335 -> "about 2.5 million" (row counts here are planner estimates, so round them). */
const approx = (v: number) => (v >= 10_000_000 ? `about ${Math.round(v / 1_000_000)} million` : v >= 1_000_000 ? `about ${(Math.round(v / 100_000) / 10).toLocaleString("en-US")} million` : n(v));
const monthName = (ym: string) => new Date(ym + "-15").toLocaleDateString("en-GB", { month: "long", year: "numeric" });

type Tile = { title: string; figure: string; detail: string };

/** What the data covers. Country lists come from the coverage counts, so they stay right as data is added. */
function tiles(c: Coverage | null, rows: CountryRow[] | null): Tile[] {
  const most = (k: "samples" | "drill_holes", n: number) => (rows ? topCountries(rows, (r) => r[k], n) : "");
  return [
    {
      title: "Deposits and occurrences",
      figure: c ? n(c.occurrences) : "Hundreds of thousands",
      detail: `mineral sites${c ? ` in ${c.occurrenceCountries} countries` : ""}, from national and regional geological survey catalogues, including seabed sites in European waters.`,
    },
    {
      title: "Rock and sediment chemistry",
      figure: c ? `${n(c.samples)} samples` : "Millions of samples",
      detail: `${c && c.analyses ? `${approx(c.analyses).replace(/^about/, "About")} analyses` : "Tens of millions of analyses"}${c && c.sampleSurveys ? ` from ${c.sampleSurveys} survey collections` : ""}.${rows ? ` The most samples are from ${most("samples", 8)}.` : ""}`,
    },
    {
      title: "Drill holes",
      figure: c && c.drillHoles ? `${approx(c.drillHoles)} holes` : "Drill holes",
      detail: `Collars, downhole assays and reported intercepts.${rows ? ` Most are in ${most("drill_holes", 4)}.` : ""}`,
    },
    {
      title: "Mines, smelters and refineries",
      figure: c && c.facilitySites ? `${n(c.facilitySites)} facility sites` : "Mineral facilities",
      detail: `${c && c.facilityCountries ? `In ${c.facilityCountries} countries, w` : "W"}ith capacities from the U.S. Geological Survey (2024 Minerals Yearbook and regional compilations), newest figure per facility.`,
    },
    {
      title: "Supply chain and trade",
      figure: c && c.tradeFlows ? `${approx(c.tradeFlows).replace(/^about/, "About")} trade flows` : "Trade and supply data",
      detail: `Mineral and metal trade 2012-2024 (CEPII BACI)${c && c.exportRestrictionCountries ? `, export restrictions in ${c.exportRestrictionCountries} countries (OECD)` : ", export restrictions (OECD)"}, EU import reliance${c && c.rmisMaterials ? ` for ${c.rmisMaterials} materials` : ""} (JRC), production concentration (USGS) and${c && c.eitiCountries ? ` payments to governments in ${c.eitiCountries} countries` : " payments to governments"} (EITI).`,
    },
    {
      title: "Research and policy library",
      figure: c ? `${n(c.documents)} documents` : "Hundreds of documents",
      detail: "Research papers, government and industry reports, and internal notes. Answers name the document and, where known, the page.",
    },
    {
      title: "Company financials",
      figure: c ? `${c.companies} companies` : "Selected miners",
      detail: c
        ? `Annual statements ${c.firstFiscalYear ?? ""}${c.lastFiscalYear ? `–${c.lastFiscalYear}` : ""}; ${c.companiesMultiYear} have three or more years, enough for trends and price-sensitivity tests.`
        : "Annual statements, with ten years for most.",
    },
    {
      title: "Commodity prices",
      figure: c ? `${c.priceSeries} series` : "Hundreds of series",
      detail: `Monthly prices from the ${IMF_PRICES_ENABLED ? "IMF and World Bank" : "World Bank (Pink Sheet)"}${c?.latestMonthly ? ` to ${monthName(c.latestMonthly)}` : ""}, plus annual USGS series, and BIS exchange rates.`,
    },
    {
      title: "Projects and ownership",
      figure: c ? `${n(c.projects)} projects` : "Company projects",
      detail: c ? `Who owns what, with stakes. ${c.projectsPlaced} have a known position (some only to the nearest town), so only those can be shown on a map.` : "Who owns what, with stakes.",
    },
  ];
}

const LIMITS = [
  "Prices are monthly or annual averages, not live quotes, and the company financials are annual statements.",
  "Positions are as catalogued by the source. Some are only accurate to tens of kilometres, and not every asset can be placed on a map.",
  "Most geochemistry here is regional survey data: it points to anomalies worth a look. Drill-hole assays and intercepts are as reported or calculated from the assays; none of it is a resource estimate.",
  "Statistical links between prices and results rest on 8 to 10 annual points. They describe the past and are not forecasts.",
  "Answers are written by AI from this data and show the sources they used. Please check anything you will rely on. Nothing here is investment advice.",
];

export type Guest = { left?: number; limit?: number };

/** The front page: ask a question, see what the database holds, pick a tool. */
export function IntroPanel({ input, setInput, onAsk, onExamples, onSnapshot, guest, busy }: {
  input: string; setInput: (v: string) => void; onAsk: (prompt?: string) => void; onExamples: () => void; onSnapshot: () => void; guest: Guest | null; busy: boolean;
}) {
  const [cov, setCov] = useState<Coverage | null>(null);
  const [rows, setRows] = useState<CountryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/coverage")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && d && !d.error && setCov(d as Coverage))
      .catch(() => undefined);
    fetch("/api/country-coverage")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => live && (d?.rows ? setRows(d.rows as CountryRow[]) : setFailed(true)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  const examples = FRONT_EXAMPLES.flatMap((t) => DEMO_CARDS.filter((c) => c.title === t));

  return (
    <div className="mx-auto max-w-5xl px-1 pb-8 text-sm text-gray-300">
      <section className="mx-auto max-w-3xl pb-10 pt-6 md:pb-12 md:pt-12">
        <h2 className="text-balance text-2xl font-semibold leading-tight text-gray-100 md:text-3xl">Ask about critical minerals, in plain English</h2>
        <p className="mt-2 max-w-xl text-gray-400">Deposits, chemistry, companies, prices and policy, answered from the database with the sources shown.</p>
        <form
          onSubmit={(e) => { e.preventDefault(); onAsk(); }}
          className="mt-5 flex gap-2 rounded-xl border border-gray-600 bg-gray-900 p-2 focus-within:border-teal-400"
        >
          <input
            aria-label="Your question"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question…"
            className="min-w-0 flex-1 bg-transparent px-3 py-2 text-base text-gray-100 placeholder-gray-400 focus:outline-none"
          />
          <button type="submit" disabled={busy || !input.trim()} className="rounded-lg bg-teal-300 px-5 py-2 font-semibold text-gray-950 hover:bg-teal-200 disabled:opacity-60">Ask</button>
        </form>
        {guest && (
          <p className="mt-2 text-xs text-gray-400">
            {typeof guest.left === "number" && typeof guest.limit === "number" && `${guest.left} of ${guest.limit} questions left today. `}Questions you ask are logged for the host.
          </p>
        )}
        <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {examples.map((c) => (
            <button key={c.title} type="button" disabled={busy} title={c.description} onClick={() => onAsk(c.prompt)} className="border-b border-gray-800 py-2.5 text-left text-teal-100 hover:border-gray-600 hover:text-white">
              {c.title}
            </button>
          ))}
        </div>
        <button type="button" onClick={onExamples} className="mt-3 text-gray-400 underline hover:text-gray-200">More examples</button>
      </section>

      <div className="border-t border-gray-800 py-7"><HomeMap rows={rows} documents={cov?.documents ?? null} failed={failed} /></div>
      <div className="border-t border-gray-800 py-7"><ToolList onSnapshot={onSnapshot} /></div>

      <details className="border-t border-gray-800 py-3">
        <summary className="cursor-pointer text-gray-100">What the data covers</summary>
        <div className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          {tiles(cov, rows).map((t) => (
            <div key={t.title}>
              <p className="font-medium text-gray-100">{t.title}: {t.figure}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-400">{t.detail}</p>
            </div>
          ))}
        </div>
      </details>
      <details className="border-y border-gray-800 py-3">
        <summary className="cursor-pointer text-gray-100">Good to know before relying on an answer</summary>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-gray-400">
          {LIMITS.map((l) => (
            <li key={l}>{l}</li>
          ))}
          <li>The demo examples open a saved, dated answer straight away. Asking in your own words runs live on the current data and usually takes 10 to 30 seconds.</li>
        </ul>
      </details>
    </div>
  );
}
