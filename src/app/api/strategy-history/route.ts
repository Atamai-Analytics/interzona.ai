import { NextResponse } from "next/server";
import { labAllowed } from "@/lib/lab";
import { loadHistory } from "@/lib/games-data";

export const dynamic = "force-dynamic";

// Export bans and quotas by year for /tools/games (Decision Lab: owner only until the flag is on). Database only, no model cost.
export async function GET() {
  if (!(await labAllowed())) return NextResponse.json({ error: "This tool is not open yet." }, { status: 403 });
  try {
    return NextResponse.json(await loadHistory(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[strategy-history] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The export restriction history could not be loaded." }, { status: 503 });
  }
}
