import { NextResponse } from "next/server";
import { loadDeals } from "@/lib/deals-data";

export const dynamic = "force-dynamic";

// Output shares, US import sources and starting prices for the deal check (/tools/deals); the deals and the price terms are in src/lib/deals.ts and run in the browser.
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET() {
  try {
    return NextResponse.json(await loadDeals(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[deals] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The output and price data could not be loaded." }, { status: 503 });
  }
}
