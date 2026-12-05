import { NextResponse } from "next/server";
import { loadGapData, GAP_CREDITS } from "@/lib/capacity";

export const dynamic = "force-dynamic";

// IEA supply and demand rows for the capacity-gaps page (/tools/capacity-gaps); the arithmetic runs in the browser (src/lib/gaps.ts).
// Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET() {
  try {
    const d = await loadGapData();
    return NextResponse.json({ ...d, credits: GAP_CREDITS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[capacity-gaps] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The capacity data could not be loaded." }, { status: 503 });
  }
}
