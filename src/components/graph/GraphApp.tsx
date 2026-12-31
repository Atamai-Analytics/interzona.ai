"use client";

import { WorkingLine, WorkingPanel } from "@/components/Working";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { REL, TYPE_LABEL, type KgEdge, type KgNode } from "@/lib/kg";

// Knowledge graph (/tools/graph): search an entity, see what it links to (ownership, location, production, export restrictions, trade,
// funding, EU CRMA designation), recentre on any neighbour, or find the chain of links between two entities. Data from /api/graph.

// Categorical colours by entity type, fixed order (dataviz reference palette, dark steps). Colour follows the type, never the rank.
const COLOR: Record<string, string> = { company: "#338ced", project: "#e76624", country: "#00a888", mineral: "#d28e05", investor: "#e24d8b", site: "#0aac23", programme: "#9887ef", port: "#22d3ee", document: "#94a3b8" };
const TYPES = ["company", "project", "country", "mineral", "investor", "site", "programme", "port", "document"];
const W = 900, H = 640;

type Hit = KgNode & { degree: number };
type Sub = { center: KgNode; nodes: KgNode[]; edges: KgEdge[]; truncated?: { rel: string; dir: string; shown: number; total: number }[]; degrees?: Record<string, number>; statements?: string[]; sources: string[]; note: string; path?: KgEdge[]; alternatives?: KgEdge[][]; target?: KgNode | null };
type P = { x: number; y: number; vx: number; vy: number };

/** Force layout: repulsion, springs on links, a pull to the middle; the centre node is pinned. Deterministic start (by type and index). */
function layout(nodes: KgNode[], edges: KgEdge[], center: string, path: boolean): Map<string, P> {
  const pos = new Map<string, P>();
  if (path) {
    const order: string[] = [center];
    for (const e of edges) { const last = order[order.length - 1]; order.push(e.src === last ? e.dst : e.src); }
    order.forEach((id, i) => pos.set(id, { x: 90 + ((W - 330) * i) / Math.max(1, order.length - 1), y: H / 2 + (i % 2 ? -60 : 60) * (order.length > 2 ? 1 : 0), vx: 0, vy: 0 }));
    return pos;
  }
  const others = nodes.filter((n) => n.id !== center);
  const ti = (t: string) => Math.max(0, TYPES.indexOf(t));
  others.sort((a, b) => ti(a.type) - ti(b.type) || a.label.localeCompare(b.label));
  others.forEach((n, i) => { const a = (2 * Math.PI * i) / Math.max(1, others.length); const r = 180 + (i % 3) * 40; pos.set(n.id, { x: W / 2 + r * Math.cos(a), y: H / 2 + r * Math.sin(a), vx: 0, vy: 0 }); });
  pos.set(center, { x: W / 2, y: H / 2, vx: 0, vy: 0 });
  const ids = [...pos.keys()];
  const k = Math.min(9000, 2600000 / Math.max(30, ids.length * 12));
  for (let it = 0; it < 260; it++) {
    const cool = 1 - it / 260;
    for (let i = 0; i < ids.length; i++) {
      const a = pos.get(ids[i])!;
      for (let j = i + 1; j < ids.length; j++) {
        const b = pos.get(ids[j])!;
        let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy;
        if (d2 < 1) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d2 = 1; }
        const f = k / d2;
        a.vx += dx * f * 0.01; a.vy += dy * f * 0.01; b.vx -= dx * f * 0.01; b.vy -= dy * f * 0.01;
      }
    }
    for (const e of edges) {
      const a = pos.get(e.src), b = pos.get(e.dst);
      if (!a || !b) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - 110) * 0.02;
      a.vx += (dx / d) * f; a.vy += (dy / d) * f; b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
    }
    for (const id of ids) {
      const p = pos.get(id)!;
      if (id === center) { p.x = W / 2; p.y = H / 2; p.vx = p.vy = 0; continue; }
      p.vx += (W / 2 - p.x) * 0.004; p.vy += (H / 2 - p.y) * 0.006;
      p.x += Math.max(-30, Math.min(30, p.vx)) * cool; p.y += Math.max(-30, Math.min(30, p.vy)) * cool;
      p.vx *= 0.5; p.vy *= 0.5;
      p.x = Math.max(20, Math.min(W - 20, p.x)); p.y = Math.max(20, Math.min(H - 20, p.y));
    }
  }
  return pos;
}

function SearchBox({ placeholder, onPick, autoFocus }: { placeholder: string; onPick: (n: Hit) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); setSearching(false); return; }
    let stale = false;
    setSearching(true);
    const t = setTimeout(() => fetch(`/api/graph?q=${encodeURIComponent(q)}`).then((r) => r.json()).then((j) => { if (!stale) setHits(j.results ?? []); }).catch(() => { if (!stale) setHits([]); }).finally(() => { if (!stale) setSearching(false); }), 200);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);
  return (
    <div className="relative">
      <input value={q} autoFocus={autoFocus} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { onPick(hits[0]); setQ(""); setOpen(false); } }}
        placeholder={placeholder} aria-label={placeholder} className="w-64 rounded border border-gray-700 bg-gray-900 px-2 py-1 text-sm" />
      {open && searching && hits.length === 0 && <div className="absolute z-30 mt-1 w-80 rounded border border-gray-700 bg-gray-900 px-2 py-2 shadow-lg"><WorkingLine label="Searching" /></div>}
      {open && hits.length > 0 && (
        <ul className="absolute z-30 mt-1 max-h-80 w-80 overflow-auto rounded border border-gray-700 bg-gray-900 text-sm shadow-lg">
          {hits.map((h) => (
            <li key={h.id}><button onMouseDown={() => { onPick(h); setQ(""); setOpen(false); }} className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-gray-800">
              <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR[h.type] }} />
              <span className="truncate">{h.label}</span><span className="ml-auto shrink-0 text-xs text-gray-500">{TYPE_LABEL[h.type]} · {h.degree}</span>
            </button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function GraphApp() {
  const [centerId, setCenterId] = useState<string>("mineral:rare_earths");
  const [toId, setToId] = useState<string>("");
  const [more, setMore] = useState(false);
  const [rels, setRels] = useState<string[]>([]);
  const [sub, setSub] = useState<Sub | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get("id")) setCenterId(p.get("id")!);
    if (p.get("to")) setToId(p.get("to")!);
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    let stale = false;
    const qs = new URLSearchParams({ id: centerId });
    if (toId) qs.set("to", toId);
    else { if (more) qs.set("more", "1"); if (rels.length) qs.set("rels", rels.join(",")); }
    setLoading(true); setError(null);
    fetch(`/api/graph?${qs}`).then((r) => r.json()).then((j) => { if (stale) return; if (j.error) setError(j.error); else { setSub(j); setSel(null); if (j.center?.id && j.center.id !== centerId) setCenterId(j.center.id); } }).catch(() => setError("Could not load the knowledge graph. Please reload the page.")).finally(() => setLoading(false));
    const u = new URL(window.location.href);
    u.searchParams.set("id", centerId);
    if (toId) u.searchParams.set("to", toId); else u.searchParams.delete("to");
    window.history.replaceState(null, "", u.toString());
    return () => { stale = true; };
  }, [ready, centerId, toId, more, rels]);

  const isPath = !!toId;
  const pos = useMemo(() => (sub ? layout(sub.nodes, sub.edges, sub.center.id, isPath) : new Map<string, P>()), [sub, isPath]);
  const nodeById = useMemo(() => new Map((sub?.nodes ?? []).map((n) => [n.id, n])), [sub]);
  const focus = hover ?? sel;
  const focusEdges = useMemo(() => new Set((sub?.edges ?? []).filter((e) => focus && (e.src === focus || e.dst === focus)).map((e) => e.edge_id)), [sub, focus]);
  const deg = (id: string) => sub?.degrees?.[id] ?? 1;
  const radius = (n: KgNode) => (n.id === sub?.center.id ? 12 : Math.max(5, Math.min(11, 4 + Math.log2(1 + deg(n.id)))));
  const labelled = useMemo(() => {
    if (!sub) return new Set<string>();
    if (isPath || sub.nodes.length <= 40) return new Set(sub.nodes.map((n) => n.id));
    return new Set([sub.center.id, ...[...sub.nodes].sort((a, b) => deg(b.id) - deg(a.id)).slice(0, 18).map((n) => n.id)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, isPath]);
  const selNode = sel ? nodeById.get(sel) : null;
  const linkWords = (e: KgEdge, from: string) => {
    const fwd = e.src === from;
    const o = nodeById.get(fwd ? e.dst : e.src);
    const [f, r] = REL[e.rel] ?? [e.rel, e.rel];
    return { words: fwd ? f : r, other: o, mineral: e.rel === "main_supplier_of" && e.mineral ? e.mineral.replace(/_/g, " ") : null };
  };
  const selEdges = sel && sub ? sub.edges.filter((e) => e.src === sel || e.dst === sel) : [];
  const relsPresent = useMemo(() => [...new Set((sub?.edges ?? []).map((e) => e.rel))], [sub]);

  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/" className="text-sm text-gray-400 hover:text-gray-200">← Platform</Link>
        <h1 className="text-lg font-semibold">Knowledge graph</h1>
        <p className="text-xs text-gray-400">Who owns what, where it is, what it produces, who restricts exports, who supplies whom and which documents cover it - each link with its source.</p>
        <div className="ml-auto flex gap-3 text-xs"><Link href="/tools/compare" className="text-amber-300 hover:underline">Policy and sources</Link><Link href="/tools/risk" className="text-sky-300 hover:underline">Supply risk</Link><Link href="/tools/exposure" className="text-violet-300 hover:underline">Country exposure</Link><Link href="/" className="text-emerald-300 hover:underline">Ask in chat</Link></div>
      </header>
      <main className="mx-auto max-w-[1500px] space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <SearchBox placeholder="Find a company, project, country, document…" onPick={(h) => { setToId(""); setRels([]); setCenterId(h.id); }} autoFocus />
          <span className="text-gray-500">or</span>
          <span className="text-gray-400">connect {sub?.center.label ?? "it"} to</span>
          <SearchBox placeholder="…another entity" onPick={(h) => setToId(h.id)} />
          {isPath && <button onClick={() => setToId("")} className="rounded border border-gray-700 px-2 py-1 text-xs hover:bg-gray-800">Back to links</button>}
          {!isPath && <label className="flex items-center gap-1.5 text-xs text-gray-300"><input type="checkbox" checked={more} onChange={(e) => setMore(e.target.checked)} />Second ring (neighbours&apos; links)</label>}
          {loading && sub && <WorkingLine label="Loading links" />}
        </div>
        {error && <p className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
        {!isPath && relsPresent.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-gray-400">Links:</span>
            {Object.keys(REL).filter((r) => relsPresent.includes(r) || rels.includes(r)).map((r) => {
              const on = !rels.length || rels.includes(r);
              return <button key={r} aria-pressed={on} onClick={() => setRels(rels.includes(r) ? rels.filter((x) => x !== r) : [...rels, r])} className={`rounded border px-2 py-0.5 ${rels.includes(r) ? "border-amber-600 bg-amber-950/40 text-amber-100" : on ? "border-gray-700 text-gray-300 hover:bg-gray-800" : "border-gray-800 text-gray-500"}`}>{REL[r][0]}</button>;
            })}
            {rels.length > 0 && <button onClick={() => setRels([])} className="text-gray-400 hover:underline">all</button>}
          </div>
        )}
        {loading && !sub && <WorkingPanel label="Loading the graph" />}
        {sub && (
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div className="rounded border border-gray-800 bg-gray-900/50 p-2">
              <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Knowledge graph around ${sub.center.label}`} onClick={() => setSel(null)}>
                {sub.edges.map((e) => {
                  const a = pos.get(e.src), b = pos.get(e.dst);
                  if (!a || !b) return null;
                  const hi = focusEdges.has(e.edge_id) || isPath;
                  return <line key={e.edge_id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hi ? "#e5e7eb" : "#4b5563"} strokeOpacity={hi ? 0.9 : focus ? 0.15 : 0.45} strokeWidth={hi ? 1.6 : 1} />;
                })}
                {isPath && (() => { let cur = sub.center.id; return sub.edges.map((e) => {
                  const a = pos.get(e.src), b = pos.get(e.dst);
                  const w = linkWords(e, cur);
                  cur = e.src === cur ? e.dst : e.src;
                  if (!a || !b) return null;
                  return <text key={`t${e.edge_id}`} x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 8} textAnchor="middle" fontSize={11} fill="#d1d5db" stroke="#030712" strokeWidth={3} paintOrder="stroke">{w.words} →</text>;
                }); })()}
                {sub.nodes.map((n) => {
                  const p = pos.get(n.id);
                  if (!p) return null;
                  const dim = focus && focus !== n.id && !sub.edges.some((e) => focusEdges.has(e.edge_id) && (e.src === n.id || e.dst === n.id));
                  return (
                    <g key={n.id} transform={`translate(${p.x},${p.y})`} className="cursor-pointer" opacity={dim ? 0.3 : 1}
                      onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}
                      onClick={(ev) => { ev.stopPropagation(); setSel(n.id); }} onDoubleClick={(ev) => { ev.stopPropagation(); setToId(""); setCenterId(n.id); }}>
                      <circle r={radius(n) + 4} fill="transparent" />
                      <circle r={radius(n)} fill={COLOR[n.type] ?? "#9ca3af"} stroke={n.id === sel || n.id === sub.center.id ? "#f9fafb" : "#030712"} strokeWidth={n.id === sub.center.id ? 2.5 : 2} />
                      {(labelled.has(n.id) || n.id === focus) && <text x={radius(n) + 4} y={4} fontSize={n.id === sub.center.id ? 13 : 11} fontWeight={n.id === sub.center.id ? 600 : 400} fill="#e5e7eb" stroke="#030712" strokeWidth={3} paintOrder="stroke">{n.label.length > 34 ? n.label.slice(0, 32) + "…" : n.label}</text>}
                    </g>
                  );
                })}
              </svg>
              <div className="flex flex-wrap items-center gap-3 px-1 text-xs text-gray-300">
                {TYPES.filter((t) => sub.nodes.some((n) => n.type === t)).map((t) => <span key={t} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLOR[t] }} />{TYPE_LABEL[t]}</span>)}
                <span className="ml-auto text-gray-500">Click a dot for its links; double-click to centre on it. {sub.nodes.length} entities, {sub.edges.length} links shown.</span>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              {isPath ? (
                <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="mb-2 font-medium">{sub.center.label} → {sub.target?.label ?? "?"}</div>
                  {sub.path && sub.path.length ? (
                    <ol className="list-decimal space-y-1 pl-5 text-xs text-gray-300">{(() => { let cur = sub.center.id; return sub.path.map((e) => { const w = linkWords(e, cur); const from = nodeById.get(cur)?.label; cur = e.src === cur ? e.dst : e.src; return <li key={e.edge_id}>{from} <b>{w.words}</b> {w.other?.label}{w.mineral ? ` (${w.mineral})` : ""}{e.detail ? <span className="text-gray-400"> - {e.detail}</span> : null}<div className="text-gray-500">{e.source}</div></li>; }); })()}</ol>
                  ) : null}
                  {sub.alternatives && sub.alternatives.length > 0 && (
                    <div className="mt-3 border-t border-gray-800 pt-2 text-xs text-gray-400">
                      <div className="mb-1 text-gray-300">Other routes of the same length</div>
                      <ul className="list-disc space-y-1 pl-5">{sub.alternatives.map((p, i) => { let cur = sub.center.id; return <li key={i}>{p.map((e) => { const w = linkWords(e, cur); const from = nodeById.get(cur)?.label; cur = e.src === cur ? e.dst : e.src; return `${from} ${w.words} ${w.other?.label}${w.mineral ? ` (${w.mineral})` : ""}`; }).join(" → ")}</li>; })}</ul>
                    </div>
                  )}
                  {sub.path && sub.path.length ? null : <p className="text-xs text-gray-400">No chain of up to six recorded links joins them (chains through more than one country, mineral or EU programme are not counted, nor are shared documents: almost everything shares one).</p>}
                </div>
              ) : selNode ? (
                <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="flex items-start gap-2"><span className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR[selNode.type] }} /><div><div className="font-medium">{selNode.label}</div><div className="text-xs text-gray-400">{TYPE_LABEL[selNode.type]}{selNode.detail ? ` · ${selNode.detail}` : ""} · {deg(selNode.id)} links in all</div></div></div>
                  <div className="mt-2 flex gap-2 text-xs"><button onClick={() => { setToId(""); setCenterId(selNode.id); }} className="rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800">Centre on this</button>{selNode.id !== sub.center.id && <button onClick={() => setToId(selNode.id)} className="rounded border border-gray-700 px-2 py-0.5 hover:bg-gray-800">How is it connected to {sub.center.label}?</button>}</div>
                  <ul className="mt-2 space-y-1 text-xs text-gray-300">{selEdges.map((e) => { const w = linkWords(e, selNode.id); return <li key={e.edge_id}><b>{w.words}</b> {w.other?.label}{w.mineral ? ` (${w.mineral})` : ""}{e.detail ? <span className="text-gray-400"> - {e.detail}</span> : null}<div className="text-gray-500">{e.source}</div></li>; })}</ul>
                </div>
              ) : (
                <div className="rounded border border-gray-800 bg-gray-900/50 p-3">
                  <div className="mb-2 font-medium">{sub.center.label} <span className="text-xs font-normal text-gray-400">{TYPE_LABEL[sub.center.type]}</span></div>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-gray-300">{(sub.statements ?? []).map((s, i) => <li key={i}>{s}</li>)}</ul>
                  {sub.truncated && sub.truncated.length > 0 && <p className="mt-2 text-xs text-gray-500">Drawn: the {sub.truncated[0].shown} strongest of each kind of link ({sub.truncated.map((t) => `${REL[t.rel]?.[t.dir === "out" ? 0 : 1] ?? t.rel} ${t.total}`).join(", ")} in all). Use the link buttons to show one kind.</p>}
                </div>
              )}
              <details className="rounded border border-gray-800 bg-gray-900/50 p-3 text-xs text-gray-300">
                <summary className="cursor-pointer text-sm text-gray-200">Sources and limits</summary>
                <p className="mt-2">{sub.note}</p>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-gray-400">{sub.sources.slice(0, 20).map((s) => <li key={s}>{s}</li>)}{sub.sources.length > 20 && <li>and {sub.sources.length - 20} more</li>}</ul>
              </details>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
