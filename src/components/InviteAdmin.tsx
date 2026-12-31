"use client";

import { BusyLabel, WorkingPanel } from "@/components/Working";
import { useCallback, useEffect, useState } from "react";

type Row = {
  id: string;
  name: string;
  note: string;
  created: number;
  expires: number;
  dailyLimit: number;
  status: "active" | "expired" | "revoked";
  createdBy?: string;
  contracts?: boolean;
  stats: { questions: number; contracts: number; units: number; lastSeen: number | null; up: number; down: number };
};
type Limits = { maxDays: number; maxDaily: number; maxActive: number };
type Req = { t: number; kind: string; text: string; about: string; name: string };
type ListReply = { role: "owner" | "inviter"; name?: string; limits?: Limits; active?: number; invites: Row[]; requests?: Req[] };
const KIND_LABEL: Record<string, string> = { coverage: "Missing data or coverage", feature: "New feature or tool", wrong: "Something wrong in an answer", other: "Other" };
type LogRow = { t: number; q: string; units: number; tools?: string[] };

const when = (s: number | null) => (s ? new Date(s * 1000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "never");
const STATUS_STYLE = { active: "text-emerald-400", expired: "text-amber-400", revoked: "text-red-400" } as const;

async function api(body?: unknown, query = "") {
  const res = await fetch("/api/admin/invites" + query, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data;
}

export function InviteAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [me, setMe] = useState<{ role: "owner" | "inviter"; name?: string; limits?: Limits; active?: number }>({ role: "owner" });
  const [reqs, setReqs] = useState<Req[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [days, setDays] = useState(14);
  const [limit, setLimit] = useState(15);
  const [contracts, setContracts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [openLog, setOpenLog] = useState<{ id: string; rows: LogRow[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const d = (await api(undefined)) as ListReply;
      setRows(d.invites);
      setMe({ role: d.role ?? "owner", name: d.name, limits: d.limits, active: d.active });
      setReqs(d.requests ?? []);
      if (d.limits) {
        setDays((v) => Math.min(v, d.limits!.maxDays));
        setLimit((v) => Math.min(v, d.limits!.maxDaily));
      }
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const out = (await api({ action: "create", name, note, days, dailyLimit: limit, contracts })) as { invite: Row; link: string };
      setFresh({ name: out.invite.name, link: out.link });
      setCopied(false);
      setName("");
      setNote("");
      setContracts(false);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }

  async function setRevoked(id: string, revoke: boolean) {
    try {
      await api({ action: revoke ? "revoke" : "restore", id });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function setReading(id: string, on: boolean) {
    try {
      await api({ action: "contracts", id, on });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function showLog(id: string) {
    if (openLog?.id === id) return setOpenLog(null);
    try {
      setOpenLog({ id, rows: ((await api(undefined, `?log=${id}`)) as { log: LogRow[] }).log });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const inviter = me.role === "inviter";
  const maxDays = me.limits?.maxDays ?? 90;
  const maxDaily = me.limits?.maxDaily ?? 200;
  const field = "w-full rounded-md border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-gray-100 outline-none focus:border-gray-500";
  return (
    <div className="space-y-8">
      {error && <p className="rounded-md border border-red-800 bg-red-950/40 p-3 text-sm text-red-300">{error}</p>}

      {inviter && me.limits && (
        <div className="rounded-lg border border-gray-800 bg-gray-900/50 p-4 text-xs text-gray-300">
          <p>
            You can invite people to the Interzona Critical Minerals AI Platform. Each link is personal: send it to one person only. Each
            invitation lasts up to {me.limits.maxDays} days with up to {me.limits.maxDaily} questions a day, and you can have{" "}
            {me.limits.maxActive} active at once ({me.active ?? 0} now).
          </p>
          <p className="mt-2 text-gray-400">
            Please describe the platform as an invitation-only, free prototype: no pricing or subscriptions yet. To try it yourself, create an
            invitation for yourself and open the link. You see how much each invitation is used, not what people ask.
          </p>
        </div>
      )}

      <form onSubmit={create} className="grid gap-3 rounded-lg border border-gray-800 p-4 sm:grid-cols-2">
        <h2 className="text-sm font-semibold sm:col-span-2">New invitation</h2>
        <label className="text-xs text-gray-400">
          Who is it for?
          <input className={field + " mt-1"} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jane Smith, Acme Capital" maxLength={80} />
        </label>
        <label className="text-xs text-gray-400">
          {inviter ? "Note (you and the account owner see this)" : "Note (only you see this)"}
          <input className={field + " mt-1"} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </label>
        <label className="text-xs text-gray-400">
          Valid for (days, 1–{maxDays})
          <input className={field + " mt-1"} type="number" min={1} max={maxDays} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        </label>
        <label className="text-xs text-gray-400">
          Questions per day (1–{maxDaily})
          <input className={field + " mt-1"} type="number" min={1} max={maxDaily} value={limit} onChange={(e) => setLimit(Number(e.target.value))} />
        </label>
        {!inviter && (
          <label className="flex items-start gap-2 text-xs text-gray-300 sm:col-span-2">
            <input type="checkbox" className="mt-0.5" checked={contracts} onChange={(e) => setContracts(e.target.checked)} />
            Can read contracts on the Deal check page (2 a day, 10 a day for all guests together). Contracts have their own count, apart from questions.
          </label>
        )}
        <button type="submit" disabled={busy || !name.trim()} className="rounded-md bg-gray-100 px-3 py-2 text-sm font-medium text-gray-900 disabled:opacity-50 sm:col-span-2">
          {busy ? <BusyLabel>Creating…</BusyLabel> : "Create invitation link"}
        </button>
      </form>

      {fresh && (
        <div className="rounded-lg border border-emerald-700 bg-emerald-950/30 p-4 text-sm">
          <p className="font-medium text-emerald-300">Link for {fresh.name}</p>
          <p className="mt-1 text-xs text-gray-400">This is the only time the full link is shown. Copy it now and send it to them yourself.</p>
          <p className="mt-2 break-all rounded bg-gray-900 p-2 font-mono text-xs">{fresh.link}</p>
          <button
            className="mt-2 rounded-md border border-gray-600 px-3 py-1 text-xs"
            onClick={() => navigator.clipboard.writeText(fresh.link).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold">{inviter ? "Your invitations" : "Invitations"}</h2>
        {rows === null ? (
          <WorkingPanel label="Loading invitations" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-500">None yet.</p>
        ) : (
          <div className="space-y-3">
            {rows.map((r) => (
              <div key={r.id} className="rounded-lg border border-gray-800 p-3 text-sm">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">
                    {r.name}
                    {!inviter && r.createdBy && <span className="ml-2 rounded bg-sky-900/50 px-1.5 py-0.5 text-xs font-normal text-sky-300">by {r.createdBy}</span>}
                  </span>
                  <span className={STATUS_STYLE[r.status]}>{r.status}</span>
                </div>
                {r.note && <p className="text-xs text-gray-500">{r.note}</p>}
                <p className="mt-1 text-xs text-gray-400">
                  Expires {when(r.expires)} · {r.dailyLimit} questions/day · {r.stats.questions} asked · 👍 {r.stats.up} · 👎 {r.stats.down} · last seen {when(r.stats.lastSeen)}
                  {!inviter && (r.contracts || r.stats.contracts > 0) && <> · {r.stats.contracts} {r.stats.contracts === 1 ? "contract" : "contracts"} read</>}
                  {!inviter && <> · {Math.round(r.stats.units / 1000).toLocaleString("en-US")}k cost units</>}
                </p>
                {!inviter && r.contracts && <p className="mt-1 text-xs text-sky-300">Can read contracts</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!inviter && (
                    <button className="rounded-md border border-gray-700 px-2 py-1 text-xs" onClick={() => showLog(r.id)}>
                      {openLog?.id === r.id ? "Hide questions" : "Recent questions"}
                    </button>
                  )}
                  {!inviter && (r.contracts || r.status === "active") && (
                    <button className="rounded-md border border-gray-700 px-2 py-1 text-xs" onClick={() => setReading(r.id, !r.contracts)}>
                      {r.contracts ? "Stop contract reading" : "Let them read contracts"}
                    </button>
                  )}
                  {r.status === "revoked" ? (
                    <button className="rounded-md border border-gray-700 px-2 py-1 text-xs" onClick={() => setRevoked(r.id, false)}>
                      Switch back on
                    </button>
                  ) : (
                    <button className="rounded-md border border-red-800 px-2 py-1 text-xs text-red-300" onClick={() => setRevoked(r.id, true)}>
                      Switch off
                    </button>
                  )}
                </div>
                {openLog?.id === r.id && (
                  <ul className="mt-2 space-y-1 border-t border-gray-800 pt-2 text-xs text-gray-300">
                    {openLog.rows.length === 0 && <li className="text-gray-500">No questions yet.</li>}
                    {openLog.rows.map((l, k) => (
                      <li key={k}>
                        <span className="text-gray-500">{when(l.t)}</span> — {l.q}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {inviter && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Improvement requests from your invitees</h2>
          {reqs.length === 0 ? (
            <p className="text-sm text-gray-500">None yet. Guests can send one with &quot;Suggest an improvement&quot; at the top of the app.</p>
          ) : (
            <ul className="space-y-2">
              {reqs.map((r, k) => (
                <li key={k} className="rounded-lg border border-gray-800 p-3 text-sm">
                  <p className="text-xs text-gray-400">
                    {when(r.t)} · {r.name} · {KIND_LABEL[r.kind] ?? r.kind}
                    {r.about && <> · {r.about}</>}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{r.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
