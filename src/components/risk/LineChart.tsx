"use client";

import { useState } from "react";

/** Two-series blue/orange pair, checked for colour-blind separation and contrast on the dark page. */
export const LINE_COLORS = ["#3987e5", "#d95926"];
export type Series = { name: string; y: number[] };

/** Line chart of a few series over shared x values: legend, crosshair with every value, optional marked x (the reader's own setting) and level line. */
export function LineChart({ x, series, xLabel, xText, yText, xTicks, label, mark, level, xTip }: {
  x: number[]; series: Series[]; xLabel: string; xText: (v: number) => string; yText: (v: number) => string; xTicks: number[]; label: string;
  mark?: { at: number; text: string }; level?: { at: number; text: string }; xTip?: (v: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 520, H = 250, L = 58, R = 12, T = 18, B = 34;
  const all = series.flatMap((s) => s.y).concat(level ? [level.at] : []), lo = Math.min(0, ...all), hi = Math.max(...all, lo + 1e-9);
  const raw = (hi - lo) / 4, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const y0 = Math.floor(lo / step + 1e-9) * step, y1 = Math.ceil(hi / step - 1e-9) * step, ticks = Array.from({ length: Math.round((y1 - y0) / step) + 1 }, (_, i) => +(y0 + i * step).toPrecision(10));
  const x0 = x[0], x1 = x.at(-1)!, sx = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R), sy = (v: number) => H - B - ((v - y0) / (y1 - y0)) * (H - T - B);
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), v = x0 + ((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (x1 - x0);
    setHover(x.reduce((b, c, i) => (Math.abs(c - v) < Math.abs(x[b] - v) ? i : b), 0));
  };
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-x-4 text-xs text-gray-300">{series.map((s, i) => <span key={s.name} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: LINE_COLORS[i] }} />{s.name}</span>)}</div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" aria-label={label} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} stroke={t === 0 ? "#6b7280" : "#374151"} strokeWidth={t === 0 ? 1 : 0.5} /><text x={L - 6} y={sy(t) + 3} textAnchor="end" fontSize={10} fill="#9ca3af">{yText(t)}</text></g>)}
          {xTicks.map((t) => <text key={t} x={sx(t)} y={H - B + 14} textAnchor="middle" fontSize={10} fill="#9ca3af">{xText(t)}</text>)}
          <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={10} fill="#9ca3af">{xLabel}</text>
          {level && <g><line x1={L} x2={W - R} y1={sy(level.at)} y2={sy(level.at)} stroke="#9ca3af" strokeDasharray="4 3" /><text x={W - R} y={sy(level.at) - 4} textAnchor="end" fontSize={10} fill="#d1d5db">{level.text}</text></g>}
          {mark && mark.at >= x0 && mark.at <= x1 && <g><line x1={sx(mark.at)} x2={sx(mark.at)} y1={T} y2={H - B} stroke="#d1d5db" strokeDasharray="3 3" /><text x={sx(mark.at) + (sx(mark.at) > W - 130 ? -4 : 4)} y={T - 5} textAnchor={sx(mark.at) > W - 130 ? "end" : "start"} fontSize={10} fill="#d1d5db">{mark.text}</text></g>}
          {series.map((s, i) => <path key={s.name} d={s.y.map((v, j) => `${j ? "L" : "M"}${sx(x[j]).toFixed(1)},${sy(v).toFixed(1)}`).join("")} fill="none" stroke={LINE_COLORS[i]} strokeWidth={2} strokeLinejoin="round" />)}
          {hover !== null && <g><line x1={sx(x[hover])} x2={sx(x[hover])} y1={T} y2={H - B} stroke="#6b7280" />{series.map((s, i) => <circle key={s.name} cx={sx(x[hover])} cy={sy(s.y[hover])} r={4} fill={LINE_COLORS[i]} stroke="#0a0f1a" strokeWidth={2} />)}</g>}
        </svg>
        {hover !== null && (
          <div className="pointer-events-none absolute top-6 max-w-[48%] rounded border border-gray-700 bg-gray-900/95 px-2 py-1 text-xs" style={sx(x[hover]) > W / 2 ? { right: `${(100 * (W - sx(x[hover]) + 8)) / W}%` } : { left: `${(100 * (sx(x[hover]) + 8)) / W}%` }}>
            <div className="text-gray-400">{xTip ? xTip(x[hover]) : `${xText(x[hover])} ${xLabel.toLowerCase()}`}</div>
            {series.map((s, i) => <div key={s.name} className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-3 shrink-0" style={{ background: LINE_COLORS[i] }} /><b className="font-medium tabular-nums">{yText(s.y[hover])}</b><span className="text-gray-400">{s.name}</span></div>)}
          </div>
        )}
      </div>
    </div>
  );
}
