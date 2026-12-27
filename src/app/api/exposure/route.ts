import { NextResponse } from "next/server";
import { loadSummary, loadAllRows, loadImporterRows, loadMineralRows, loadRefs, resolveMineral, EXPOSURE_CREDITS } from "@/lib/exposure-data";

export const dynamic = "force-dynamic";

// Country exposure index for /tools/exposure: the per-importer summary, plus one importer's rows (?c=EU27) or one mineral across importers
// (?m=rare_earths), or every importer x stage row for the heat map (?view=matrix). Signed-in visitors only, via the middleware. Database only, no model cost.
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const c = (u.searchParams.get("c") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const m = resolveMineral(u.searchParams.get("m") ?? "");
    const summary = await loadSummary();
    const rows = u.searchParams.get("view") === "matrix" ? await loadAllRows() : c ? await loadImporterRows(c) : m ? await loadMineralRows(m) : [];
    const refs = c && u.searchParams.get("view") !== "matrix" ? await loadRefs(c) : null;
    return NextResponse.json({ summary, rows, refs, credits: EXPOSURE_CREDITS }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[exposure] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The exposure data could not be loaded." }, { status: 503 });
  }
}
