import { NextRequest, NextResponse } from "next/server";
import { loadFlowNetwork, FLOW_CREDITS } from "@/lib/flownet";

export const dynamic = "force-dynamic";

// Network for the Simulator page (/tools/risk/simulator): nodes and edges of the rare-earth flow network for one year. The simulation runs in the
// browser (src/lib/flowsim.ts). Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET(req: NextRequest) {
  const year = Number(req.nextUrl.searchParams.get("year")) || 2025;
  try {
    const net = await loadFlowNetwork(year);
    return NextResponse.json({ network: net, credits: FLOW_CREDITS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[risk/flow] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The flow network could not be loaded." }, { status: 503 });
  }
}
