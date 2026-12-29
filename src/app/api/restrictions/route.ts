import { NextResponse } from "next/server";
import { loadRestrictions } from "@/lib/restrictions-data";

export const dynamic = "force-dynamic";

// Prices and output for the restriction history (/tools/restrictions); the cases and the arithmetic are in src/lib/restrictions.ts and run in the browser.
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET() {
  try {
    return NextResponse.json(await loadRestrictions(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[restrictions] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The price and output data could not be loaded." }, { status: 503 });
  }
}
