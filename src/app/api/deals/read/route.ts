import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession, sameOrigin } from "@/lib/auth";
import { CONSENT, MAX_TEXT, MIN_TEXT, parseReply, REQUEST, SYSTEM, words } from "@/lib/contract";
import { admit, contractsLeft, LIMITS } from "@/lib/guard";
import { getInvite, inviteStatus } from "@/lib/invites";
import { reportAiFailure } from "@/lib/outage";
import type { Session } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// "Read a contract" on the deal check, for the owner and for guests whose invitation has it switched on. The browser sends the contract's text (never the file), this route makes one
// model call with citations on, and returns the answers with their quotes. The text is not stored, and neither it, the reply nor an error message
// from the model API may be logged: the activity record holds the number of words and the version of the wording agreed to, nothing else. Events (NDJSON): wait, then done | error.

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.DEAL_MODEL || process.env.CHAT_MODEL || "claude-sonnet-5-5";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

async function mayRead(s: Session | null): Promise<boolean> {
  if (s?.r === "owner") return true;
  if (s?.r !== "guest" || !s.i) return false;
  const inv = await getInvite(s.i);
  return !!inv && inviteStatus(inv) === "active" && inv.contracts === true;
}

export async function GET(req: NextRequest) {
  const s = await getSession(req), reply = (x: Record<string, unknown>) => NextResponse.json(x, { headers: { "Cache-Control": "no-store" } });
  try {
    if (!(await mayRead(s))) return reply({ allowed: false });
    return reply(s?.r === "guest" ? { allowed: true, left: await contractsLeft(s.i!), limit: LIMITS.contractsPerGuestDay } : { allowed: true });
  } catch { return reply({ allowed: false }); }
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  try {
    if (!(await mayRead(session))) return fail("Reading a contract is not switched on for this sign-in.", 403);
  } catch { return fail("We couldn't check your invitation just now, so nothing was sent to the AI. Please try again in a moment.", 503); }
  if (!sameOrigin(req)) return fail("Please use the page itself.", 403);
  let text: string;
  try {
    const b = (await req.json()) as { text?: unknown; agreed?: unknown } | null;
    if (typeof b?.text !== "string") return fail("There is no text to read.", 400);
    if (b.agreed !== CONSENT.version) return fail("Please read and accept the wording above the button. If you already did, reload the page: the wording has changed.", 400);
    text = b.text;
  } catch { return fail("The text could not be read.", 400); }
  if (text.trim().length < MIN_TEXT) return fail("This text is too short to be a contract.", 400);
  if (text.length > MAX_TEXT) return fail("This contract is too long to read in one go.", 400);
  const admission = await admit(req, { session, question: `Contract read: ${words(text).toLocaleString("en-US")} words, agreed to the wording of ${CONSENT.version}`, contract: true });
  if (!admission.ok) return NextResponse.json({ error: admission.message }, { status: admission.status, headers: admission.retryAfterSec ? { "Retry-After": String(admission.retryAfterSec) } : undefined });

  const started = Date.now(), totals = { turns: 0, input: 0, cache_read: 0, cache_write: 0, output: 0 }, enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: Record<string, unknown>) => { try { controller.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { /* the visitor has gone */ } };
      emit({ type: "wait" });
      const beat = setInterval(() => emit({ type: "wait" }), 10_000);
      let outcome = "answered", written = 0;
      try {
        const reply = anthropic.messages.stream({
          model: MODEL, max_tokens: 16_000, output_config: { effort: "medium" }, system: SYSTEM,
          messages: [{ role: "user", content: [
            { type: "document", source: { type: "text", media_type: "text/plain", data: text }, title: "Agreement", citations: { enabled: true } },
            { type: "text", text: REQUEST },
          ] }],
        }, { signal: req.signal });
        // Kept as it goes, so that a read stopped half-way still counts towards the day's cost limits.
        reply.on("streamEvent", (e) => {
          if (e.type === "message_start") Object.assign(totals, { turns: 1, input: e.message.usage.input_tokens });
          else if (e.type === "content_block_delta" && e.delta.type === "text_delta") written += e.delta.text.length;
        });
        const final = await reply.finalMessage();
        Object.assign(totals, { turns: 1, input: final.usage.input_tokens, cache_read: final.usage.cache_read_input_tokens ?? 0, cache_write: final.usage.cache_creation_input_tokens ?? 0, output: final.usage.output_tokens });
        const items = parseReply(final.content.flatMap((c) => (c.type === "text" ? [{ text: c.text, quotes: (c.citations ?? []).map((q) => q.cited_text) }] : [])));
        if (final.stop_reason !== "end_turn" || !items.length) {
          outcome = "error";
          emit({ type: "error", message: final.stop_reason === "refusal" ? "The AI declined to read this text. You can still enter the deal yourself." : "The AI did not give a complete answer. Please try again, or enter the deal yourself." });
        } else emit({ type: "done", items });
      } catch (e) {
        outcome = req.signal.aborted ? "stopped" : "error";
        // Estimates, at about 2.3 characters a token, with 1,500 for the unseen part of the answer; an error before the AI started costs nothing.
        if (req.signal.aborted && !totals.turns) Object.assign(totals, { turns: 1, input: Math.round(text.length / 2.3) });
        if (totals.turns) totals.output = Math.round(written / 2.3) + 1500;
        // Only the kind of error: the API's message could repeat parts of the contract.
        console.error("[deals/read] failed:", e instanceof Anthropic.APIError ? `${e.name} ${e.status ?? ""}` : e instanceof Error ? e.name : "unknown");
        // A visitor who left is not a fault. Only the kind of fault is recorded, never its text.
        if (!req.signal.aborted) emit({ type: "error", message: (await reportAiFailure(e, "the contract reader", "The contract could not be read just now. Please try again.", "You can still enter the deal yourself.")).message });
      } finally {
        clearInterval(beat);
        await admission.finish(totals, { outcome, tools: ["contract reader"], ms: Date.now() - started });
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", ...(admission.setCookie ? { "Set-Cookie": admission.setCookie } : {}) } });
}
