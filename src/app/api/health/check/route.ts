import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getPool } from "@/lib/db";
import { recordCheck, sendMail } from "@/lib/outage";
import { classify, HARD, type OutageKind } from "@/lib/outage-rules";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

// The 15-minute check (see vercel.json): one tiny question to the model the chat uses, and one tiny query to the database. Vercel sends
// CRON_SECRET with each call; everyone else is turned away, and without the secret in place nobody gets in.

async function askAi(): Promise<OutageKind | null> {
  const ai = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 20_000 });
  try {
    await ai.messages.create({ model: process.env.CHAT_MODEL || "claude-sonnet-5-5", max_tokens: 8, messages: [{ role: "user", content: "Say OK" }] });
    return null;
  } catch (e) { return classify(e); }
}
async function askDatabase(): Promise<OutageKind | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([getPool().query("select 1"), new Promise((_, no) => { timer = setTimeout(() => no(new Error("timeout")), 15_000); })]);
    return null;
  } catch { return "database"; }
  finally { clearTimeout(timer); }
}
/** Three tries before a passing fault counts; a credit, limit or key error counts at once. */
async function tries(ask: () => Promise<OutageKind | null>): Promise<OutageKind | null> {
  for (let i = 1; ; i++) {
    const k = await ask();
    if (!k || HARD.includes(k) || i === 3) return k;
    await new Promise((ok) => setTimeout(ok, Number(process.env.HEALTH_RETRY_MS) || 15_000));
  }
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const [ai, database] = await Promise.all([tries(askAi), tries(askDatabase)]);
  const failed = database ?? ai; // without the database nothing works, so it comes first
  try {
    return NextResponse.json({ failed, step: await recordCheck(failed) });
  } catch (e) {
    // The store that holds the invitations and this state does not answer: guests are turned away while it is down. One email a day.
    console.error("[health/check] no store:", String(e).slice(0, 120));
    await sendMail({ subject: "app.interzona.ai: the store for invitations does not answer", text: "The 15-minute check could not reach the Redis store (Upstash, in Vercel under Storage). While it is down, invited guests cannot use the app." }, `store-${new Date().toISOString().slice(0, 10)}`);
    return NextResponse.json({ failed, step: "no store" }, { status: 503 });
  }
}
