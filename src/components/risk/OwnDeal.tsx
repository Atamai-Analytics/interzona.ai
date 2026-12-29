"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { DEALS, share, type Basis } from "@/lib/deals";
import { blankDeal, CODED, hasTerm, KEYS, LOOK_FOR, MAX_DEALS, MAX_FILE, PICKS, pickLabel, problems, readDeal, readDraft, received, weakSpots, type Key, type OwnDeal, type OwnTerm } from "@/lib/own-deal";
import { BASIS, box, nameOf, pct, QUESTIONS, type Data } from "./deal-parts";

// The visitor's own deal on the deal check. It is kept in the browser (localStorage) and in files the visitor saves; nothing on this page sends it anywhere.

const STORE = "interzona-own-deals", DRAFT = "interzona-own-draft-", field = "mt-1 w-full rounded border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm text-gray-100", button = "rounded border border-gray-700 px-3 py-1 text-sm hover:bg-gray-800";
const dealName = (id: string) => DEALS.find((d) => d.id === id)?.name ?? id;
export const newId = () => `d${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const money = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 2 : v < 1000 ? 1 : 0 });

function readStore(): OwnDeal[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORE) ?? "[]");
    return (Array.isArray(raw) ? raw : []).slice(0, MAX_DEALS).flatMap((x) => { const id = (x as { id?: unknown } | null)?.id, d = typeof id === "string" && /^[a-z0-9]{1,40}$/.test(id) ? readDeal(x, id) : null; return d ? [d] : []; });
  } catch { return []; }
}
/** A half-filled form is kept in this tab only (sessionStorage), so the Back button, a reload or another page does not lose it. `slot` is "new" or the id of the deal being changed. */
function readDraftOf(slot: string): OwnDeal | null {
  try { const raw = window.sessionStorage.getItem(DRAFT + slot); return raw ? readDraft(JSON.parse(raw), slot === "new" ? newId() : slot) : null; } catch { return null; }
}
function keepDraft(slot: string, d: OwnDeal | null) {
  try { if (d) window.sessionStorage.setItem(DRAFT + slot, JSON.stringify(d)); else window.sessionStorage.removeItem(DRAFT + slot); } catch { /* the form still works, it just cannot be brought back */ }
}
export const hasNewDraft = () => readDraftOf("new") !== null;
/** Hands the form a deal to start from (the contract reader does this). It counts as unsaved. */
export const startNewDeal = (d: OwnDeal) => keepDraft("new", d);
export type Own = { deals: OwnDeal[]; note: string; setNote: (s: string) => void; save: (d: OwnDeal) => boolean; remove: (id: string) => void };
export function useOwnDeals(): Own {
  const [deals, setDeals] = useState<OwnDeal[]>([]), [note, setNote] = useState("");
  useEffect(() => {
    const load = () => setDeals(readStore());
    load();
    window.addEventListener("storage", load); // another tab changed the list
    return () => window.removeEventListener("storage", load);
  }, []);
  const write = useCallback((next: OwnDeal[]) => {
    setDeals(next);
    try { window.localStorage.setItem(STORE, JSON.stringify(next)); setNote(""); } catch { setNote("This browser did not let us keep the change. Save each deal as a file before you close the page."); }
  }, []);
  const save = useCallback((d: OwnDeal) => {
    const now = readStore(), at = now.findIndex((x) => x.id === d.id);
    if (at < 0 && now.length >= MAX_DEALS) { setNote(`This browser already holds ${MAX_DEALS} deals. Save one as a file and delete it to make room.`); return false; }
    write(at < 0 ? [d, ...now] : now.map((x) => (x.id === d.id ? d : x)));
    return true;
  }, [write]);
  return { deals, note, setNote, save, remove: useCallback((id: string) => { keepDraft(id, null); write(readStore().filter((x) => x.id !== id)); }, [write]) };
}

export function OpenDealFile({ own, open }: { own: Own; open: (hash: string) => void }) {
  const read = async (file: File | undefined) => {
    if (!file) return;
    let d: OwnDeal | null = null;
    try { if (file.size <= MAX_FILE) d = readDeal((JSON.parse(await file.text()) as { deal?: unknown } | null)?.deal, newId()); } catch { /* not a deal file */ }
    if (!d) own.setNote("That file is not a deal saved from this page.");
    else if (own.save(d)) open(`own-${d.id}`);
  };
  return <label className="cursor-pointer rounded border border-gray-700 px-2 py-1 text-xs focus-within:ring-1 focus-within:ring-sky-500 hover:bg-gray-800">Open a saved deal<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} /></label>;
}

const Field = ({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) => <label className={`block text-xs text-gray-300 ${className}`}>{label}{children}</label>;
const NumberField = ({ label, value, set, placeholder }: { label: string; value: number | null; set: (v: number | null) => void; placeholder?: string }) => (
  <Field label={label}><input type="number" min={0} step="any" inputMode="decimal" placeholder={placeholder} defaultValue={value ?? ""} onChange={(e) => { const v = e.target.valueAsNumber; set(Number.isFinite(v) && v >= 0 ? v : null); }} className={field} /></Field>
);

export function OwnDealForm({ start, data, own, open }: { start: OwnDeal | undefined; data: Data | null; own: Own; open: (hash: string) => void }) {
  const slot = start?.id ?? "new", [draft] = useState(() => readDraftOf(slot)), [d, setD] = useState<OwnDeal>(() => draft ?? start ?? blankDeal(newId())), [tried, setTried] = useState(false), [dirty, setDirty] = useState(draft !== null), [brought, setBrought] = useState(draft !== null), [round, setRound] = useState(0);
  useEffect(() => { if (dirty) keepDraft(slot, d); }, [dirty, slot, d]);
  const clear = () => { keepDraft(slot, null); setD(start ?? blankDeal(newId())); setDirty(false); setBrought(false); setTried(false); setRound((n) => n + 1); };
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const set = (x: Partial<OwnDeal>) => { setDirty(true); setD((o) => ({ ...o, ...x })); }, term = (x: Partial<OwnTerm>) => set({ term: { ...d.term, ...x } }), wrong = problems(d);
  const note = (k: Key, x: Partial<{ text: string; ref: string }>) => set({ notes: { ...d.notes, [k]: { ...d.notes[k], ...x } } });
  const outputs = data ? Object.entries(data.output) : [], commodities = [...new Set(outputs.map(([k]) => k.split("|")[0]))].sort();
  const countries = [...new Set(outputs.filter(([k]) => k.startsWith(`${d.commodity}|`)).flatMap(([, o]) => Object.keys(o.t)))].filter((c) => c !== "World" && c !== "Other countries").sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
  const back = start ? `own-${start.id}` : "";
  return (
    <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); setTried(true); if (!wrong.length && own.save({ ...d, name: d.name.trim(), a: d.a.trim(), b: d.b.trim() })) { keepDraft(slot, null); open(`own-${d.id}`); } }}>
      <div className={box}>
        <button type="button" onClick={() => open(back)} className="mb-2 text-sm text-sky-300 hover:underline">← {start ? "Back to the deal" : "All deals"}</button>
        <h2 className="text-xl font-semibold">{start ? "Change your deal" : "Enter your own deal"}</h2>
        <p className="mt-1 max-w-3xl text-sm text-gray-300">What you type here stays in this browser. This form does not send it to our server, the database or the AI. Anyone who uses this browser can see saved deals, so delete them on a shared computer. If you leave before saving, a half-filled form is kept until you close this tab.</p>
        {brought && <p role="status" className="mt-2 max-w-3xl rounded border border-sky-800 bg-sky-950/40 px-2 py-1 text-sm text-sky-100">This form holds a deal you have not saved yet. <button type="button" onClick={clear} className="underline hover:text-white">{start ? "Go back to the saved deal" : "Clear the form"}</button></p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Name of the deal"><input value={d.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} className={field} /></Field>
          <Field label="First side (for example the mine or the host country)"><input value={d.a} maxLength={60} onChange={(e) => set({ a: e.target.value })} className={field} /></Field>
          <Field label="Second side (for example the buyer or the investor)"><input value={d.b} maxLength={60} onChange={(e) => set({ b: e.target.value })} className={field} /></Field>
          <Field label="Mineral"><select value={d.commodity} onChange={(e) => set({ commodity: e.target.value, country: "" })} className={field}><option value="">Other, or not listed</option>{[...new Set([...commodities, ...(d.commodity ? [d.commodity] : [])])].map((c) => <option key={c}>{c}</option>)}</select></Field>
          {d.commodity ? <Field label="Producing country (fills in its share of world output)"><select value={d.country} onChange={(e) => set({ country: e.target.value })} className={field}><option value="">None, or not listed</option>{[...new Set([...countries, ...(d.country ? [d.country] : [])])].map((c) => <option key={c} value={c}>{nameOf(c)}</option>)}</select></Field>
            : <Field label="Name of the mineral (optional)"><input value={d.mineral} maxLength={60} onChange={(e) => set({ mineral: e.target.value })} className={field} /></Field>}
          <Field label="What are you reading from?"><select value={d.basis} onChange={(e) => set({ basis: e.target.value as Basis })} className={field}>{(Object.keys(BASIS) as Basis[]).map((k) => <option key={k} value={k}>{BASIS[k].short}</option>)}</select></Field>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {QUESTIONS.map(([k, question, why]) => (
          <fieldset key={k} className={box}>
            <legend className="sr-only">{question}</legend>
            <div className="text-sm font-semibold" aria-hidden>{question}</div><p className="text-xs text-gray-400">{k === "other" ? "The side with better options has more bargaining power." : why}</p>
            <Field label="Answer" className="mt-2"><select value={d.codes[k]} onChange={(e) => set({ codes: { ...d.codes, [k]: e.target.value } })} className={field}>{PICKS[k].map(([c]) => <option key={c} value={c}>{pickLabel(k, c, d.a.trim(), d.b.trim())}</option>)}</select></Field>
            <Field label="Note (optional)" className="mt-2"><textarea rows={2} maxLength={1000} value={d.notes[k].text} onChange={(e) => note(k, { text: e.target.value })} className={field} /></Field>
            <Field label="Article or clause (optional)" className="mt-2"><input maxLength={120} value={d.notes[k].ref} onChange={(e) => note(k, { ref: e.target.value })} className={field} /></Field>
          </fieldset>
        ))}
        <fieldset className={box}>
          <legend className="sr-only">Price term</legend>
          <div className="text-sm font-semibold" aria-hidden>Price term (optional)</div><p className="text-xs text-gray-400">Leave empty if the deal simply follows the market. Use the same unit throughout.</p>
          <div key={round} className="mt-2 grid grid-cols-2 gap-3">
            <Field label="Unit"><input maxLength={20} value={d.term.unit} onChange={(e) => term({ unit: e.target.value })} className={field} /></Field>
            <NumberField label="Market price now" value={d.term.market} set={(v) => term({ market: v })} />
            <NumberField label="Floor: lowest price the seller gets" value={d.term.floor} set={(v) => term({ floor: v })} />
            <NumberField label="Ceiling: highest price the seller gets" value={d.term.ceiling} set={(v) => term({ ceiling: v })} />
            <NumberField label="Buyer's share of the gain above the floor, %" value={d.term.share} set={(v) => term({ share: v })} />
          </div>
        </fieldset>
      </div>
      {tried && wrong.length > 0 && <ul role="alert" className="list-disc rounded border border-red-800 bg-red-950/40 px-3 py-2 pl-7 text-sm text-red-200">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>}
      {own.note && <p role="alert" className="rounded border border-amber-700 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">{own.note}</p>}
      <button type="submit" className="rounded border border-sky-700 bg-sky-900/50 px-4 py-1.5 text-sm text-sky-100 hover:bg-sky-800/60">Save and see the result</button>
    </form>
  );
}

function OwnPrice({ t }: { t: OwnTerm }) {
  const top = 2 * Math.max(t.floor ?? 0, t.ceiling ?? 0, t.market ?? 0) || 1, step = top / 200, [price, setPrice] = useState(t.market ?? t.floor ?? t.ceiling ?? 0);
  const get = received(price, t), gap = get - price, W = 560, H = 210, L = 52, R = 12, T = 12, B = 34, at = Array.from({ length: 201 }, (_, i) => i * step);
  const x = (v: number) => L + (v / top) * (W - L - R), y = (v: number) => T + (1 - v / (top * 1.04)) * (H - T - B), path = (f: (p: number) => number) => at.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(1)},${y(f(p)).toFixed(1)}`).join(""), ticks = [0, 1, 2, 3, 4].map((i) => (i * top) / 4);
  const same = Math.abs(gap) < top * 1e-6;
  return (
    <div className={box}>
      <h3 className="text-sm font-medium">What if the price moves?</h3>
      <div className="mt-2 grid gap-4 lg:grid-cols-2">
        <div>
          <label className="block text-sm">Market price: <b className="tabular-nums">{money(price)}</b> {t.unit}<input type="range" min={0} max={top} step={step} value={price} onChange={(e) => setPrice(+e.target.value)} className="mt-1 w-full accent-sky-500" /></label>
          <p className="mt-3 text-lg font-semibold" aria-live="polite">The seller gets {money(get)} {t.unit}</p>
          <p className="text-sm text-gray-300">{same ? "The same as the market price." : gap > 0 ? `${money(gap)} more than the market: the floor holds.` : `${money(-gap)} less than the market: ${t.ceiling !== null && get === t.ceiling ? "the ceiling applies" : "the buyer takes its share of the gain"}.`}</p>
          <p className="mt-2 text-xs text-gray-400">{[t.floor !== null && `Floor ${money(t.floor)}`, t.ceiling !== null && `ceiling ${money(t.ceiling)}`, t.share !== null && `buyer's share above the floor ${money(t.share)}%`].filter(Boolean).join(", ").replace(/^c/, "C")}. The buyer&apos;s share comes off first, then the ceiling applies. Check that your contract works the same way.</p>
        </div>
        <div>
          <div className="flex gap-4 text-xs text-gray-400"><span><span className="text-[#338ced]" aria-hidden>━</span> The seller gets</span><span><span aria-hidden>┅</span> Market price</span></div>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="What the seller gets at different market prices">
            {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#6b7280" : "#1f2937"} /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#9ca3af">{money(v)}</text><text x={x(v)} y={H - 18} textAnchor={v === top ? "end" : "middle"} fontSize="11" fill="#9ca3af">{money(v)}</text></g>)}
            <text x={(L + W - R) / 2} y={H - 3} textAnchor="middle" fontSize="11" fill="#9ca3af">Market price, {t.unit}</text>
            <path d={path((p) => p)} fill="none" stroke="#9ca3af" strokeWidth="1.5" strokeDasharray="5 4" /><path d={path((p) => received(p, t))} fill="none" stroke="#338ced" strokeWidth="2" />
            <line x1={x(price)} x2={x(price)} y1={T} y2={H - B} stroke="#9ca3af" strokeDasharray="3 3" /><circle cx={x(price)} cy={y(get)} r="5" fill="#338ced" stroke="#111827" strokeWidth="2" />
          </svg>
        </div>
      </div>
    </div>
  );
}

export function OwnDealView({ d, data, own, open }: { d: OwnDeal; data: Data | null; own: Own; open: (hash: string) => void }) {
  const [sure, setSure] = useState(false), points = weakSpots(d), missing = KEYS.filter((k) => d.codes[k] === "unknown"), b = BASIS[d.basis];
  const file = () => {
    const a = document.createElement("a"), deal = { ...d, id: undefined };
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: "interzona-deal", version: 1, deal }, null, 2)], { type: "application/json" }));
    a.download = `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 50) || "deal"}.json`;
    a.click();
  };
  const link = (id: string, i: number) => <span key={id}>{i ? ", " : ""}<button onClick={() => open(id)} className="text-sky-300 hover:underline">{dealName(id)}</button></span>;
  const stages = d.commodity && data ? (["mine", "refinery"] as const).flatMap((s) => { const o = data.output[`${d.commodity}|${s}`]; return o ? [{ s, o }] : []; }) : [];
  return (
    <div className="space-y-4">
      <div className={box}>
        <button onClick={() => open("")} className="mb-2 text-sm text-sky-300 hover:underline">← All deals</button>
        <div className="flex flex-wrap items-start gap-2"><h2 className="mr-auto text-xl font-semibold">{d.name}</h2>
          <button onClick={() => open(`own-edit-${d.id}`)} className={button}>Change</button><button onClick={file} className={button}>Save as a file</button>
          {sure ? <><button onClick={() => { own.remove(d.id); open(""); }} className="rounded border border-red-700 bg-red-950/50 px-3 py-1 text-sm text-red-100 hover:bg-red-900/50">Delete for good</button><button onClick={() => setSure(false)} className={button}>Keep it</button></> : <button onClick={() => setSure(true)} className={button}>Delete</button>}</div>
        <p className="text-sm text-gray-400">{[`${d.a} and ${d.b}`, d.commodity || d.mineral, d.country && nameOf(d.country)].filter(Boolean).join(" · ")}</p>
        <p className="mt-2 text-xs text-gray-400"><span aria-hidden>{b.mark}</span> Read from: {b.short.toLowerCase()}. Entered by you and kept in this browser. Not legal advice.</p>
        {own.note && <p className="mt-2 rounded border border-amber-700 bg-amber-950/30 px-2 py-1 text-sm text-amber-100">{own.note}</p>}
      </div>
      <div className={box}>
        <h3 className="text-sm font-medium">Points to check</h3>
        {points.length > 0 ? <ul className="mt-2 space-y-3">{points.map((p) => (
          <li key={p.id} className="border-l-2 border-amber-600 pl-3 text-sm"><p className="font-medium text-gray-100">{p.text}</p><p className="text-gray-300">Ask: {p.ask}</p>{p.same.length > 0 && <p className="text-xs text-gray-400">Same pattern: {p.same.map(link)}</p>}</li>
        ))}</ul> : <p className="mt-1 text-sm text-gray-300">{missing.length === KEYS.length ? "Answer some of the questions to see points to check." : "None of our fixed rules found a weak spot in your answers. That does not mean the deal is safe."}</p>}
        {missing.length > 0 && <div className="mt-3 border-t border-gray-800 pt-2 text-sm"><p className="font-medium">Still to find</p><ul className="mt-1 list-disc space-y-1 pl-5 text-gray-300">{missing.map((k) => <li key={k}><b>{QUESTIONS.find(([q]) => q === k)![1]}</b> {LOOK_FOR[k]}</li>)}</ul></div>}
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {QUESTIONS.map(([k, question, why]) => {
          const same = k === "firm" || k === "exit" || k === "check" ? DEALS.filter((x) => { const c = CODED[x.id][k], mine = d.codes[k], one = (v: string) => (k === "firm" && (v === "a" || v === "b") ? "one" : v); return mine !== "unknown" && one(c) === one(mine); }) : [];
          return (
            <div key={k} className={box}>
              <h3 className="mb-1 text-xs text-gray-400" title={why}>{question}</h3>
              <p className="text-base font-semibold">{pickLabel(k, d.codes[k], d.a, d.b)}</p>
              {d.notes[k].text && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-200">{d.notes[k].text}</p>}{d.notes[k].ref && <p className="mt-1 text-xs text-gray-400">{d.notes[k].ref}</p>}
              {same.length > 0 && <p className="mt-2 text-xs text-gray-400">{k === "firm" && (d.codes.firm === "a" || d.codes.firm === "b") ? "Also mostly on one side" : "Same answer"}: {same.map((x, i) => link(x.id, i))}</p>}
              {k === "other" && stages.length > 0 && <ul className="mt-2 space-y-0.5 border-t border-gray-800 pt-2 text-xs text-gray-300">{stages.map(({ s, o }) => {
                const verb = s === "mine" ? "mined" : "refined", v = d.country ? share(o.t[d.country], o.t.World) : null, top = Object.entries(o.t).filter(([c]) => c !== "World" && c !== "Other countries").sort((p, q) => q[1] - p[1])[0], lead = top && share(top[1], o.t.World);
                return <li key={s}>World {d.commodity.toLowerCase()} {verb}, {o.year}: {d.country && <>{nameOf(d.country)} {v === null ? "no figure" : <b>{pct(v)}</b>}{top && top[0] !== d.country ? "; " : ""}</>}{top && top[0] !== d.country && lead !== null && <>largest, {nameOf(top[0])} <b>{pct(lead)}</b></>}{top && top[0] === d.country && " (the largest)"}</li>;
              })}</ul>}
            </div>
          );
        })}
      </div>
      {hasTerm(d.term) && <OwnPrice t={d.term} />}
    </div>
  );
}
