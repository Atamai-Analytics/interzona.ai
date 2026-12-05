import type { Brief } from "@/lib/flowbrief";
import type { FlowNetwork, FlowResult } from "@/lib/flowsim";

// Printable scenario brief (light, A4-friendly). Server component: no interaction, so the chart is static with direct labels and the
// numbers are also in the tables (relief rule for the lighter hues on white).

// Light steps of the same region colours as the simulator chart (dataviz reference palette); colour follows the region, never its rank.
const REGION_COLOR: Record<string, string> = { EU: "#257de0", USA: "#f47230", JPN: "#00b894", KOR: "#f2a600", IND: "#ee7fac", MEX: "#008a17", VNM: "#6a4ce2", THA: "#ec4647" };
const WORLD = "#6b7280";

function DayChart({ r, regions, names }: { r: FlowResult; regions: string[]; names: Record<string, string> }) {
  const W = 700, H = 220, L = 36, R = 96, T = 10, B = 24;
  const days = r.days;
  const x = (d: number) => L + ((W - L - R) * d) / Math.max(1, days - 1);
  const y = (v: number) => T + ((H - T - B) * (100 - v)) / 100;
  const lines = [{ id: "world", name: "World", color: WORLD, get: (i: number) => r.series[i].world }, ...regions.map((g) => ({ id: g, name: names[g] ?? g, color: REGION_COLOR[g], get: (i: number) => r.series[i].regions[g] ?? 100 }))];
  const ends = lines.map((l) => ({ ...l, yy: y(l.get(r.series.length - 1)) })).sort((a, b) => a.yy - b.yy);
  for (let i = 1; i < ends.length; i++) if (ends[i].yy - ends[i - 1].yy < 11) ends[i].yy = ends[i - 1].yy + 11;
  const step = days > 400 ? 90 : days > 200 ? 60 : 30;
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Share of normal daily demand met, by day">
        {[0, 25, 50, 75, 100].map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={0.6} /><text x={L - 5} y={y(t) + 3} textAnchor="end" fontSize={9} fill="#6b7280">{t}%</text></g>)}
        {Array.from({ length: Math.floor((days - 1) / step) + 1 }, (_, i) => i * step).map((d) => <text key={d} x={x(d)} y={H - 8} textAnchor="middle" fontSize={9} fill="#6b7280">day {d}</text>)}
        {lines.map((l) => <path key={l.id} d={r.series.map((s, i) => `${i ? "L" : "M"}${x(s.day).toFixed(1)},${y(l.get(i)).toFixed(1)}`).join("")} fill="none" stroke={l.color} strokeWidth={2} strokeDasharray={l.id === "world" ? "4 3" : undefined} />)}
        {ends.map((l) => <text key={l.id} x={W - R + 6} y={l.yy + 3} fontSize={9} fill="#374151">{l.name}</text>)}
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-3 text-[11px] text-gray-600">
        {lines.map((l) => <span key={l.id} className="flex items-center gap-1"><span className="inline-block h-0.5 w-4" style={{ background: l.color }} />{l.name}</span>)}
        <span className="ml-auto">Share of normal daily demand met</span>
      </figcaption>
    </figure>
  );
}

const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="mb-1.5 mt-5 text-[11px] font-semibold uppercase tracking-wider text-gray-500">{children}</h2>;

export function FlowBriefView({ brief, net, credits }: { brief: Brief; net: FlowNetwork; credits: string[] }) {
  const r = brief.result;
  const names = Object.fromEntries(net.nodes.map((n) => [n.node, n.name]));
  const chartRegions = r.regions.filter((g) => g.shortfallKt > 0 && REGION_COLOR[g.node]).slice(0, 4).map((g) => g.node);
  const prepared = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const hit = r.regions.filter((g) => g.shortfallKt > 0);
  return (
    <article className="mx-auto my-4 max-w-[820px] bg-white px-8 py-8 text-[13px] leading-relaxed text-gray-900 shadow-sm print:my-0 print:shadow-none md:px-12">
      <header className="border-b border-gray-300 pb-3">
        <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-gray-500"><span>Interzona · Scenario brief</span><span>Scenario arithmetic, not a forecast</span></div>
        <h1 className="mt-2 text-xl font-semibold leading-snug">{brief.title}</h1>
        <p className="mt-1 text-xs text-gray-600">Magnet rare earths (Nd, Pr, Dy, Tb) · {net.year} network · {r.days}-day run · prepared {prepared}</p>
      </header>

      <H2>Key judgement</H2>
      {brief.keyJudgement.map((s, i) => <p key={i} className={i === 0 ? "font-medium" : "mt-1"}>{s}</p>)}

      <H2>The scenario</H2>
      <ul className="list-disc pl-5">{brief.scenario.map((s, i) => <li key={i}>{s}</li>)}</ul>

      <H2>Who runs short</H2>
      {hit.length === 0 ? <p>No region runs short under these assumptions.</p> : (
        <table className="w-full text-xs">
          <thead className="text-gray-500"><tr className="border-b border-gray-200"><th className="py-1 text-left font-medium">Region</th><th className="pl-3 text-right font-medium">Demand (kt)</th><th className="pl-3 text-right font-medium">Not met (kt)</th><th className="pl-3 text-right font-medium">Not met</th><th className="pl-3 text-right font-medium">First short</th><th className="pl-3 text-right font-medium">Lowest day</th><th className="pl-3 text-right font-medium">Back to normal</th></tr></thead>
          <tbody>{r.regions.map((g) => (
            <tr key={g.node} className={`border-b border-gray-100 ${g.shortfallKt === 0 ? "text-gray-400" : ""}`}>
              <td className="py-0.5">{g.name}</td><td className="pl-3 text-right tabular-nums">{g.demandKt}</td><td className="pl-3 text-right tabular-nums">{g.shortfallKt}</td><td className="pl-3 text-right tabular-nums">{g.shortfallPct}%</td>
              <td className="pl-3 text-right tabular-nums">{g.firstShortDay !== null ? `day ${g.firstShortDay}` : "–"}</td><td className="pl-3 text-right tabular-nums">{g.worstDayPct}%</td>
              <td className="pl-3 text-right tabular-nums">{g.firstShortDay === null ? "–" : g.recoveredDay !== null ? `day ${g.recoveredDay}` : "not in run"}</td>
            </tr>
          ))}</tbody>
        </table>
      )}

      <H2>Day by day</H2>
      <DayChart r={r} regions={chartRegions} names={names} />

      <H2>What drives the answer</H2>
      <table className="w-full text-xs">
        <thead className="text-gray-500"><tr className="border-b border-gray-200"><th className="py-1 text-left font-medium">Same scenario, but…</th><th className="pl-3 text-right font-medium">Not met (kt)</th><th className="pl-3 text-right font-medium">Share of demand</th><th className="pl-3 text-right font-medium">First shortage</th><th className="pl-3 text-left font-medium">Worst region</th></tr></thead>
        <tbody>{brief.sensitivity.map((x, i) => (
          <tr key={i} className={`border-b border-gray-100 ${i === 0 ? "font-medium" : ""}`}>
            <td className="py-0.5">{x.case}</td><td className="pl-3 text-right tabular-nums">{x.shortfallKt}</td><td className="pl-3 text-right tabular-nums">{x.shortfallPct}%</td>
            <td className="pl-3 text-right tabular-nums">{x.firstShortDay !== null ? `day ${x.firstShortDay}` : "none"}</td><td className="pl-3">{x.worstRegion}</td>
          </tr>
        ))}</tbody>
      </table>
      <ul className="mt-2 list-disc pl-5 text-xs text-gray-700">{brief.drivers.map((s, i) => <li key={i}>{s}</li>)}</ul>

      <H2>What we do not know</H2>
      <ul className="list-disc pl-5">{brief.unknowns.map((s, i) => <li key={i}>{s}</li>)}</ul>

      <H2>Assumptions</H2>
      <ul className="list-disc pl-5 text-xs text-gray-700">{brief.assumptions.map((s, i) => <li key={i}>{s}</li>)}</ul>

      <footer className="mt-6 space-y-1 border-t border-gray-300 pt-3 text-[11px] text-gray-500">
        {brief.method.map((s, i) => <p key={i}>{s}</p>)}
        <p>Sources: {credits.join("; ")}.</p>
        <p>Interzona Critical Minerals AI Platform (prototype). Check important figures against the original sources.</p>
      </footer>
    </article>
  );
}
