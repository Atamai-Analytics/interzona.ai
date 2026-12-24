import { HELP, type Tool } from "@/lib/labhelp";

/** Collapsed "How it works" box with a worked example, for one Decision Lab tool. The link is a full page load, so the tool reads the example's numbers. */
export function HowItWorks({ tool, className = "" }: { tool: Tool; className?: string }) {
  const { how, example: e } = HELP[tool];
  return (
    <details className={`rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300 ${className}`}>
      <summary className="cursor-pointer text-sm text-lime-200">How it works, with an example</summary>
      <div className="mt-2 max-w-3xl space-y-3 leading-relaxed">
        <ul className="list-disc space-y-1 pl-5">{how.map((s) => <li key={s}>{s}</li>)}</ul>
        <div className="border-t border-gray-800 pt-3">
          <h3 className="font-medium text-gray-100">Example, with made-up numbers</h3>
          <p className="mt-1">{e.intro}</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">{e.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {e.table && <table className="mt-2 w-full max-w-md"><thead><tr>{e.table.head.map((h) => <th key={h} className="py-1 text-right font-medium text-gray-100 first:text-left">{h}</th>)}</tr></thead>
            <tbody>{e.table.rows.map((r) => <tr key={r[0]} className="border-t border-gray-800">{r.map((c, i) => <td key={i} className="py-1 text-right tabular-nums first:text-left">{c}</td>)}</tr>)}</tbody></table>}
          <p className="mt-2 text-gray-100">{e.lesson}</p>
          <p className="mt-2"><a href={e.href} className="text-lime-300 hover:underline">{e.link} →</a></p>
        </div>
      </div>
    </details>
  );
}
