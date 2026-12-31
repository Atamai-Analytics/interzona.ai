"use client";

import { WorkingLine } from "@/components/Working";
import { useCallback, useEffect, useRef, useState } from "react";
import { cents, check, CONSENT, hideNames, joinPages, MAX_NAMES, MAX_TEXT, MIN_TEXT, suggestionLabel, tidy, toDeal, words, type Item, type Reading } from "@/lib/contract";
import { LOOK_FOR } from "@/lib/own-deal";
import { pdfPages } from "@/lib/pdf-text";
import { box, QUESTIONS, type Data } from "./deal-parts";
import { hasNewDraft, newId, startNewDeal } from "./OwnDeal";

// "Read a contract": the text is taken out of the PDF here in the browser, the visitor checks it and may hide names, and only then is the text sent
// (POST /api/deals/read). Everything is held in the page's memory, in DealsApp, so the Back button keeps it and closing or reloading the tab drops it.

type State = { pages: string[]; from: string; paste: string; names: string; agreed: boolean; busy: "" | "pdf" | "ai"; error: string; reading: Reading | null; used: string[]; moved: boolean };
const EMPTY: State = { pages: [], from: "", paste: "", names: "", agreed: false, busy: "", error: "", reading: null, used: [], moved: false };
const button = "rounded border border-gray-700 px-3 py-1 text-sm hover:bg-gray-800", main = "rounded border border-sky-700 bg-sky-900/50 px-4 py-1.5 text-sm text-sky-100 hover:bg-sky-800/60 disabled:cursor-not-allowed disabled:opacity-50", area = "mt-1 w-full rounded border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm text-gray-100";
const PRICE_NAMES: Record<string, string> = { floor: "Floor: lowest price the seller gets", ceiling: "Ceiling: highest price the seller gets", share: "Buyer's share of the gain above the floor" };
const nameList = (s: string) => s.split("\n").map((n) => n.trim()).filter(Boolean);

export function useReader() {
  // left and limit: a guest's contracts for today; the owner has none.
  const [access, setAccess] = useState<{ allowed: boolean; left?: number; limit?: number }>({ allowed: false }), [s, setS] = useState<State>(EMPTY), stop = useRef<AbortController | null>(null), run = useRef(0);
  // After a read only the count is refreshed: a failed check must not take the page, and the text in it, away.
  const refresh = useCallback((first: boolean) => { fetch("/api/deals/read").then((r) => (r.ok ? r.json() : null)).then((j) => { if (first || j?.allowed === true) setAccess({ allowed: j?.allowed === true, left: j?.left, limit: j?.limit }); }).catch(() => undefined); }, []);
  useEffect(() => refresh(true), [refresh]);
  const set = useCallback((x: Partial<State>) => setS((o) => ({ ...o, ...x })), []);
  const holds = s.pages.length > 0 || s.paste.trim() !== "";
  useEffect(() => {
    if (!holds || s.moved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [holds, s.moved]);
  const clear = () => { run.current++; stop.current?.abort(); setS(EMPTY); };
  const openPdf = async (file: File | undefined) => {
    if (!file) return;
    const mine = ++run.current;
    set({ busy: "pdf", error: "" });
    try { const pages = await pdfPages(file); if (mine === run.current) setS({ ...EMPTY, pages, from: file.name }); }
    catch (e) { if (mine === run.current) set({ busy: "", error: e instanceof Error ? e.message : "That file could not be read." }); }
  };
  const send = async () => {
    const mine = ++run.current, { pages, hidden } = hideNames(s.pages, nameList(s.names)), abort = new AbortController();
    stop.current = abort;
    set({ busy: "ai", error: "" });
    const done = (x: Partial<State>) => { if (mine === run.current) set({ busy: "", agreed: false, ...x }); };
    try {
      const r = await fetch("/api/deals/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: joinPages(pages), agreed: s.agreed && CONSENT.version }), signal: abort.signal });
      if (!r.ok) return done({ error: ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "The contract could not be read just now." });
      const last = (await r.text()).trim().split("\n").map((l) => JSON.parse(l) as { type: string; message?: string; items?: Item[] }).findLast((e) => e.type !== "wait");
      if (last?.type === "done" && last.items) done({ reading: check(last.items, pages, hidden), used: [], moved: false });
      else done({ error: last?.message ?? "The answer was cut off. Please try again." });
    } catch { done({ error: abort.signal.aborted ? "Stopped. The part already read may still be charged." : "The connection was lost. Please try again." }); }
    finally { refresh(false); }
  };
  return { ...access, s, set, clear, openPdf, send, cancel: () => stop.current?.abort(), holds };
}
export type Reader = ReturnType<typeof useReader>;

export function ReadContract({ r, data, open }: { r: Reader; data: Data | null; open: (hash: string) => void }) {
  const { s, set } = r;
  return (
    <div className="space-y-4">
      <div className={box}>
        <button onClick={() => open("")} className="mb-2 text-sm text-sky-300 hover:underline">← All deals</button>
        <div className="flex flex-wrap items-start gap-2"><h2 className="mr-auto text-xl font-semibold">Read a contract</h2>{r.holds && <button onClick={r.clear} className={button}>Start again</button>}</div>
        <p className="mt-1 max-w-3xl text-sm text-gray-300">The AI looks for answers to the five questions and for price terms, and shows the words it relies on. You decide which answers to use. It gives no score and no legal advice.</p>
        <details className="mt-2 max-w-3xl text-sm text-gray-300">
          <summary className="cursor-pointer text-gray-200">What happens to the text</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>A PDF is opened in your browser. The file itself is not uploaded.</li>
            <li>Nothing is sent until you have seen the text and pressed “Send to the AI”. The page then says where it goes and asks you to confirm that you may share it.</li>
            <li>Many contracts forbid sharing them with others. Hiding names may not be enough: check before you send.</li>
          </ul>
        </details>
      </div>
      {s.error && <p role="alert" className="rounded border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">{s.error}</p>}
      {s.reading ? <Review r={r} reading={s.reading} data={data} open={open} /> : s.pages.length ? <CheckText r={r} /> : (
        <div className={`${box} space-y-4`}>
          <label className="block text-sm">Choose a PDF<input type="file" accept=".pdf,application/pdf" disabled={s.busy !== ""} onChange={(e) => { void r.openPdf(e.target.files?.[0]); e.target.value = ""; }} className="mt-1 block w-full text-sm text-gray-300 file:mr-3 file:rounded file:border-0 file:bg-gray-800 file:px-3 file:py-1.5 file:text-sm file:text-gray-100 hover:file:bg-gray-700" /></label>
          {s.busy === "pdf" && <WorkingLine label="Opening the PDF in your browser" />}
          <label className="block text-sm">Or paste the text<textarea rows={8} value={s.paste} onChange={(e) => set({ paste: e.target.value, error: "" })} className={area} /></label>
          <button disabled={s.busy !== "" || !s.paste.trim()} onClick={() => { const t = tidy(s.paste); if (t.length < MIN_TEXT) set({ error: "This text is too short to be a contract." }); else set({ pages: [t], from: "", error: "" }); }} className={main}>Check the text</button>
        </div>
      )}
    </div>
  );
}

function CheckText({ r }: { r: Reader }) {
  const { s, set } = r, { pages, hidden } = hideNames(s.pages, nameList(s.names)), text = joinPages(pages), long = text.length > MAX_TEXT, busy = s.busy === "ai";
  return (
    <div className={`${box} space-y-4`}>
      <p className="text-sm text-gray-200">{s.from && <><b className="break-all">{s.from}</b>: </>}{words(text).toLocaleString("en-US")} words{pages.length > 1 ? ` on ${pages.length} pages` : ""}. Reading it should cost about {cents(text.length)} US cents.</p>
      {long && <p role="alert" className="text-sm text-red-200">This is too long to read in one go (about 80,000 words is the most). Start again and paste the parts that matter, such as the promises, the price and the ending of the agreement.</p>}
      <label className="block text-sm">Names to hide, one per line (optional)
        <textarea rows={3} disabled={busy} value={s.names} onChange={(e) => set({ names: e.target.value })} placeholder={"Example Mining Limited\nExample Mining"} className={area} /></label>
      <p className="text-xs text-gray-400">Each name is replaced before sending and put back in the answers. List every form of a name, such as the short one. Addresses, places and signatures are not hidden unless you add them. Up to {MAX_NAMES} names.</p>
      {hidden.length > 0 && <ul className="text-sm text-gray-300">{hidden.map((h) => <li key={h.name} className={h.count ? "" : "text-amber-200"}>{h.name} → {h.count ? `${h.put}, ${h.count} ${h.count === 1 ? "time" : "times"}` : "not in the text"}</li>)}</ul>}
      <div><div className="text-sm">Exactly this text will be sent</div><div tabIndex={0} role="region" aria-label="Text to be sent" className="mt-1 max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded border border-gray-800 bg-gray-950 p-2 text-xs text-gray-300">{text}</div></div>
      <div className="max-w-3xl rounded border border-gray-700 p-3 text-sm">
        <h3 className="font-semibold">Before you send this contract</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-300">{CONSENT.points.map((p) => <li key={p}>{p}</li>)}</ul>
        <label className="mt-3 flex items-start gap-2"><input type="checkbox" disabled={busy} checked={s.agreed} onChange={(e) => set({ agreed: e.target.checked })} className="mt-1 accent-sky-500" /> {CONSENT.promise}</label>
      </div>
      {r.limit !== undefined && <p className="text-sm text-gray-300">{r.left} of {r.limit} contracts left today. A reading counts even if you stop it.</p>}
      <div className="flex flex-wrap items-center gap-3"><button disabled={!s.agreed || long || r.left === 0 || s.busy !== ""} onClick={() => void r.send()} className={main}>Send to the AI</button>
        {busy && <><WorkingLine label="Reading the contract. This usually takes less than a minute." /><button onClick={r.cancel} className={button}>Stop</button></>}</div>
    </div>
  );
}

function Review({ r, reading, data, open }: { r: Reader; reading: Reading; data: Data | null; open: (hash: string) => void }) {
  const { s, set } = r, used = new Set(s.used), [replacing] = useState(() => hasNewDraft());
  const flip = (k: string) => set({ used: used.has(k) ? s.used.filter((x) => x !== k) : [...s.used, k], moved: false });
  const title = (k: string) => QUESTIONS.find(([q]) => q === k)?.[1] ?? PRICE_NAMES[k];
  const go = () => { startNewDeal(toDeal(reading, used, newId(), data ? [...new Set(Object.keys(data.output).map((k) => k.split("|")[0]))] : [])); set({ moved: true }); open("own-new"); };
  return (
    <>
      <div className={`${box} text-sm`}>
        <p><b>{reading.title || "Agreement"}</b>{(reading.a || reading.b) && <>: {[reading.a, reading.b].filter(Boolean).join(" and ")}</>}</p>
        <p className="mt-1 text-gray-300">{reading.found.length ? "The AI suggests the answers below. Read each quote, then choose the ones you agree with. Anything you leave out stays “Not found”, and you can change every answer in the form." : "The AI found nothing it could back with a quote. You can still fill in the form yourself."}</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">{reading.found.map((x) => { const on = used.has(x.key); return (
        <div key={x.key} className={`${box} ${on ? "border-sky-700" : ""}`}>
          <h3 className="text-xs text-gray-400">{title(x.key)}</h3>
          <p className="text-base font-semibold">{suggestionLabel(x, reading)}</p>
          {x.key === "other" && <p className="mt-1 text-xs text-amber-200">From the contract only. Think too about who else buys or sells the mineral.</p>}
          {x.why && <p className="mt-1 text-sm text-gray-200">{x.why}</p>}
          <blockquote className="mt-2 max-h-40 overflow-y-auto break-words border-l-2 border-gray-600 pl-3 text-sm text-gray-300">“{x.quote}”</blockquote>
          <p className="mt-1 text-xs text-gray-400">{[x.ref, x.page && `page ${x.page} of the PDF`].filter(Boolean).join(" · ")}</p>
          <button aria-pressed={on} onClick={() => flip(x.key)} className={`mt-2 rounded border px-3 py-1 text-sm ${on ? "border-sky-600 bg-sky-900/60 text-sky-100" : "border-gray-700 hover:bg-gray-800"}`}>{on ? "✓ Using this" : "Use this"}</button>
        </div>
      ); })}</div>
      {reading.missing.length > 0 && <div className={`${box} text-sm`}><h3 className="font-medium">Not found, or not backed by a quote</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-gray-300">{reading.missing.map((k) => <li key={k}><b>{title(k)}</b> {LOOK_FOR[k]}</li>)}</ul></div>}
      {replacing && <p className="rounded border border-amber-700 bg-amber-950/30 px-3 py-2 text-sm text-amber-100">You have a half-filled deal that is not saved. Carrying on replaces it.</p>}
      <button onClick={go} className={main}>{replacing ? "Replace it and carry on" : "Carry on to the form"}{reading.found.length ? ` with ${used.size} of ${reading.found.length} answers` : ""}</button>
    </>
  );
}
