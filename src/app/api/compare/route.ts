import { NextResponse } from "next/server";
import { loadCompare, COMPARE_CREDITS } from "@/lib/compare-data";

export const dynamic = "force-dynamic";

// USGS and IEA rows plus the critical-mineral lists for /tools/compare; the comparison runs in the browser (src/lib/compare.ts).
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET() {
  try {
    const { usgs, iea, lists } = await loadCompare();
    return NextResponse.json({ usgs, iea, lists, credits: COMPARE_CREDITS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[compare] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The comparison data could not be loaded." }, { status: 503 });
  }
}
