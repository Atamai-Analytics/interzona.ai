import { redis, redis1 } from "@/lib/redis";
import { backMail, capacityMail, classify, downMail, isOutage, nextStep, SOFT_COUNT, visitorMessage, type DownState, type OutageKind } from "@/lib/outage-rules";

// Tells the owner by email when the AI chat stops working and when it is back. Two sources: real failures reported by the AI routes
// (reportAiFailure) and a check every 15 minutes (/api/health/check, scheduled in vercel.json). Needs RESEND_API_KEY and ALERT_EMAIL; without
// them the state is still kept and shown on the Activity page. Nothing here may throw into a visitor's request.

const DOWN = "health:down", LAST_CHECK = "health:check", LAST_OUTAGE = "health:last", FAILS = "health:fails", LOCK = "health:mail";
const nowS = () => Math.floor(Date.now() / 1000);
const parse = <T,>(v: unknown): T | null => { try { return typeof v === "string" ? (JSON.parse(v) as T) : null; } catch { return null; } };

export const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.ALERT_EMAIL);

/** `key` stops the mail service from sending the same email twice when two servers, or a repeated check, try at once. */
export async function sendMail(m: { subject: string; text: string }, key: string): Promise<boolean> {
  if (!mailReady()) { console.warn("[outage] no email sent: RESEND_API_KEY or ALERT_EMAIL is not set"); return false; }
  try {
    const r = await fetch(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ from: process.env.ALERT_FROM || "Interzona alerts <onboarding@resend.dev>", to: [process.env.ALERT_EMAIL], subject: m.subject, text: m.text }),
      signal: AbortSignal.timeout(10_000), cache: "no-store",
    });
    if (!r.ok) console.error("[outage] the mail service refused the email:", r.status);
    return r.ok;
  } catch (e) {
    console.error("[outage] the email could not be sent:", String(e).slice(0, 120));
    return false;
  }
}

/** Sends the "down" email (or the daily reminder) and notes the time. If it fails, the next check tries again. */
async function mailDown(d: DownState): Promise<void> {
  if ((await redis1("SET", LOCK, 1, "NX", "EX", 60)) === null) return; // another server is sending it
  const now = nowS();
  if (await sendMail(downMail(d, now), `down-${d.since}-${d.mailed ?? 0}`)) await redis1("SET", DOWN, JSON.stringify({ ...d, mailed: now }));
}

async function open(kind: OutageKind, where: string): Promise<void> {
  const d: DownState = { since: nowS(), kind, where, mailed: null };
  if ((await redis1("SET", DOWN, JSON.stringify(d), "NX")) === null) return; // already known
  console.error(`[outage] DOWN: ${kind} (${where})`);
  await mailDown(d);
}

/** For the catch block of an AI route: records the failure, alerts when needed, and returns what to tell the visitor. */
export async function reportAiFailure(err: unknown, where: string, fallback: string, alsoTrue?: string): Promise<{ kind: OutageKind; message: string }> {
  const kind = classify(err);
  try {
    const now = nowS();
    const out = await redis([["LPUSH", FAILS, now], ["LTRIM", FAILS, 0, SOFT_COUNT - 1], ["LRANGE", FAILS, 0, SOFT_COUNT - 1]]);
    if (isOutage(kind, (out[2] as (string | number)[]).map(Number), now)) await open(kind, where);
  } catch (e) {
    console.error("[outage] could not record a failure:", String(e).slice(0, 120));
  }
  return { kind, message: visitorMessage(kind, fallback, alsoTrue) };
}

/** The app's own daily limit was reached: one email a day. */
export async function reportCapacity(day: string): Promise<void> {
  try {
    if ((await redis1("SET", `health:capacity:${day}`, 1, "NX", "EX", 129_600)) !== null) await sendMail(capacityMail(day), `capacity-${day}`);
  } catch (e) {
    console.error("[outage] could not report the daily limit:", String(e).slice(0, 120));
  }
}

/** Called by the 15-minute check with what it found. */
export async function recordCheck(failed: OutageKind | null): Promise<string> {
  const now = nowS();
  const out = await redis([["GET", DOWN], ["LRANGE", FAILS, 0, 0], ["SET", LAST_CHECK, JSON.stringify({ t: now, failed })]]);
  const down = parse<DownState>(out[0]), last = (out[1] as (string | number)[])[0];
  const step = nextStep(down, failed, last === undefined ? null : Number(last), now);
  if (step === "open") await open(failed!, "the 15-minute check");
  else if (step === "mail") await mailDown(down!);
  else if (step === "close") {
    await redis([["DEL", DOWN], ["SET", LAST_OUTAGE, JSON.stringify({ since: down!.since, until: now, kind: down!.kind })]]);
    console.log("[outage] working again");
    if (down!.mailed !== null) await sendMail(backMail(down!, now), `back-${down!.since}`);
  }
  return step;
}

export type Health = { down: DownState | null; check: { t: number; failed: OutageKind | null } | null; last: { since: number; until: number; kind: OutageKind } | null; mail: boolean };
export async function readHealth(): Promise<Health> {
  const out = await redis([["GET", DOWN], ["GET", LAST_CHECK], ["GET", LAST_OUTAGE]]);
  return { down: parse(out[0]), check: parse(out[1]), last: parse(out[2]), mail: mailReady() };
}
