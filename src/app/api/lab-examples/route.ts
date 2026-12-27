import { NextResponse } from "next/server";
import { labAllowed } from "@/lib/lab";
import { loadImporterRows } from "@/lib/exposure-data";
import { loadProjectLens } from "@/lib/projectlens-data";
import { realProjects, realSupply } from "@/lib/labreal";

export const dynamic = "force-dynamic";

// The real example for a Decision Lab tool that needs live data (?tool=supply or ?tool=projects); null when the data no longer supports it.
// Owner only until the flag is on. Database only, no model cost.
export async function GET(req: Request) {
  if (!(await labAllowed("lenses"))) return NextResponse.json({ error: "This tool is not open yet." }, { status: 403 });
  const tool = new URL(req.url).searchParams.get("tool");
  if (tool !== "supply" && tool !== "projects") return NextResponse.json({ error: "Unknown tool." }, { status: 400 });
  try {
    const real = tool === "supply" ? realSupply(await loadImporterRows("USA")) : realProjects((await loadProjectLens()).projects);
    return NextResponse.json({ real }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[lab-examples] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The example could not be loaded." }, { status: 503 });
  }
}
