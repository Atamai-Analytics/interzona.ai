import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { getSession, sameOrigin } from "@/lib/auth";
import { MAX_TEXT, MIN_TEXT, parseReply, REQUEST, SYSTEM } from "@/lib/contract";
import { admit } from "@/lib/guard";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// "Read a contract" on the deal check, for the owner's sign-in only. The browser sends the contract's text (never the file), this route makes one
// model call with citations on, and returns the answers with their quotes. The text is not stored, and neither it, the reply nor an error message
// from the model API may be logged: the activity record says "Contract read" and nothing else. Events (NDJSON): wait, then done | error.

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.DEAL_MODEL || process.env.CHAT_MODEL || "claude-sonnet-5-5";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  return NextResponse.json({ allowed: (await getSession(req))?.r === "owner" }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (session?.r !== "owner") return fail("Reading a contract is not open to this sign-in yet.", 403);
  if (!sameOrigin(req)) return fail("Please use the page itself.", 403);
  let text: string;
  try {
    const b = (await req.json()) as { text?: unknown; agreed?: unknown } | null;
    if (typeof b?.text !== "string") return fail("There is no text to read.", 400);
    if (b.agreed !== true) return fail("Please confirm that you may share this text.", 400);
    text = b.text;
  } catch { return fail("The text could not be read.", 400); }
  if (text.trim().length < MIN_TEXT) return fail("This text is too short to be a contract.", 400);
  if (text.length > MAX_TEXT) return fail("This contract is too long to read in one go.", 400);
  const admission = await admit(req, { session, question: "Contract read" });
  if (!admission.ok) return NextResponse.json({ error: admission.message }, { status: admission.status, headers: admission.retryAfterSec ? { "Retry-After": String(admission.retryAfterSec) } : undefined });

  const started = Date.now(), totals = { turns: 0, input: 0, cache_read: 0, cache_write: 0, output: 0 }, enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: Record<string, unknown>) => { try { controller.enqueue(enc.encode(JSON.stringify(e) + "\n")); } catch { /* the visitor has gone */ } };
      emit({ type: "wait" });
      const beat = setInterval(() => emit({ type: "wait" }), 10_000);
      let outcome = "answered";
      try {
        const final = await anthropic.messages.stream({
          model: MODEL, max_tokens: 16_000, output_config: { effort: "medium" }, system: SYSTEM,
          messages: [{ role: "user", content: [
            { type: "document", source: { type: "text", media_type: "text/plain", data: text }, title: "Agreement", citations: { enabled: true } },
            { type: "text", text: REQUEST },
          ] }],
        }, { signal: req.signal }).finalMessage();
        Object.assign(totals, { turns: 1, input: final.usage.input_tokens, cache_read: final.usage.cache_read_input_tokens ?? 0, cache_write: final.usage.cache_creation_input_tokens ?? 0, output: final.usage.output_tokens });
        const items = parseReply(final.content.flatMap((c) => (c.type === "text" ? [{ text: c.text, quotes: (c.citations ?? []).map((q) => q.cited_text) }] : [])));
        if (final.stop_reason !== "end_turn" || !items.length) {
          outcome = "error";
          emit({ type: "error", message: final.stop_reason === "refusal" ? "The AI declined to read this text. You can still enter the deal yourself." : "The AI did not give a complete answer. Please try again, or enter the deal yourself." });
        } else emit({ type: "done", items });
      } catch (e) {
        outcome = req.signal.aborted ? "stopped" : "error";
        // Only the kind of error: the API's message could repeat parts of the contract.
        console.error("[deals/read] failed:", e instanceof Anthropic.APIError ? `${e.name} ${e.status ?? ""}` : e instanceof Error ? e.name : "unknown");
        emit({ type: "error", message: e instanceof Anthropic.RateLimitError ? "The AI service is busy. Please try again in a few minutes." : "The contract could not be read just now. Please try again." });
      } finally {
        clearInterval(beat);
        await admission.finish(totals, { outcome, tools: ["contract reader"], ms: Date.now() - started });
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", ...(admission.setCookie ? { "Set-Cookie": admission.setCookie } : {}) } });
}
