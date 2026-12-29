import { NextResponse } from "next/server";
import { loadPriceWar } from "@/lib/pricewar-data";

export const dynamic = "force-dynamic";

// Projects, their study figures and recent prices for the price-war test (/tools/price-war); the arithmetic runs in the browser (src/lib/pricewar.ts).
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET() {
  try {
    return NextResponse.json(await loadPriceWar(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[price-war] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The project data could not be loaded." }, { status: 503 });
  }
}
