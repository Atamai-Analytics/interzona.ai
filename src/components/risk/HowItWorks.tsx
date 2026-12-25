"use client";

import { useState } from "react";
import { HELP, type Tool } from "@/lib/labhelp";
import { REAL, type Link, type Real, type Table } from "@/lib/labreal";

function Grid({ t }: { t: Table }) {
  return (
    <table className="mt-2 w-full max-w-md"><thead><tr>{t.head.map((h) => <th key={h} className="py-1 pl-2 text-right font-medium text-gray-100 first:pl-0 first:text-left">{h}</th>)}</tr></thead>
      <tbody>{t.rows.map((r) => <tr key={r[0]} className="border-t border-gray-800">{r.map((c, i) => <td key={i} className="py-1 pl-2 text-right align-top tabular-nums first:pl-0 first:text-left">{c}</td>)}</tr>)}</tbody></table>
  );
}
const Steps = ({ steps }: { steps: string[] }) => <ol className="mt-1 list-decimal space-y-1 pl-5">{steps.map((s) => <li key={s}>{s}</li>)}</ol>;
const Open = ({ href, link }: Link) => <p className="mt-2"><a href={href} className="text-lime-300 hover:underline">{link} →</a></p>;

function RealExample({ e }: { e: Real }) {
  return (
    <div className="border-t border-gray-800 pt-3">
      <h3 className="font-medium text-gray-100">{e.title}</h3>
      <p className="mt-1">{e.intro}</p>
      {e.table && <Grid t={e.table} />}
      <div className="mt-3 rounded border border-amber-900/70 bg-amber-950/20 p-2 text-amber-100">
        <h4 className="font-medium">Our assumptions</h4>
        <p className="text-amber-200/80">{e.assumeNote ?? "Interzona's own numbers, for illustration. They are not sourced estimates or forecasts, and you can change them all in the tool."}</p>
        <Grid t={e.assume} />
        <ul className="mt-2 list-disc space-y-1 pl-5">{e.why.map((s) => <li key={s}>{s}</li>)}</ul>
      </div>
      <h4 className="mt-3 font-medium text-gray-100">What they give</h4>
      <Steps steps={e.steps} />
      <p className="mt-2 text-gray-100">{e.lesson}</p>
      {e.note && <p className="mt-2 text-gray-400">{e.note}</p>}
      <p className="mt-2 break-words text-gray-400"><b className="font-medium">Sources</b>: {e.sources.join("; ")}.</p>
      {e.links.map((l) => <Open key={l.href} {...l} />)}
    </div>
  );
}

/** Collapsed "How it works" box for one Decision Lab tool, with a made-up example and a real one. The supply and project real examples are fetched when the
 *  box is first opened. The links are full page loads, so the tool reads the example's numbers. */
export function HowItWorks({ tool, className = "" }: { tool: Tool; className?: string }) {
  const { how, example } = HELP[tool];
  const [real, setReal] = useState<Real | "idle" | "loading" | "none" | "error">(REAL[tool] ?? "idle");
  const load = async () => {
    if (real !== "idle" && real !== "error") return;
    setReal("loading");
    try {
      const r = await fetch(`/api/lab-examples?tool=${tool}`);
      if (!r.ok) throw new Error(String(r.status));
      setReal(((await r.json()) as { real: Real | null }).real ?? "none");
    } catch { setReal("error"); }
  };
  return (
    <details onToggle={(e) => { if (e.currentTarget.open) void load(); }} className={`rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300 ${className}`}>
      <summary className="cursor-pointer text-sm text-lime-200">How it works, with examples</summary>
      <div className="mt-2 max-w-3xl space-y-3 leading-relaxed">
        <ul className="list-disc space-y-1 pl-5">{how.map((s) => <li key={s}>{s}</li>)}</ul>
        <div className="border-t border-gray-800 pt-3">
          <h3 className="font-medium text-gray-100">Example, with made-up numbers</h3>
          <p className="mt-1">{example.intro}</p>
          <Steps steps={example.steps} />
          {example.table && <Grid t={example.table} />}
          <p className="mt-2 text-gray-100">{example.lesson}</p>
          <Open href={example.href} link={example.link} />
        </div>
        {typeof real === "object" ? <RealExample e={real} /> : (
          <p className="border-t border-gray-800 pt-3 text-gray-400">{real === "none" ? "The real example is hidden because the latest data no longer supports it." : real === "error" ? "The real example could not be loaded. Close and reopen this box to try again." : "Loading a real example…"}</p>)}
      </div>
    </details>
  );
}
