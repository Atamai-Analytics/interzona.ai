import { NextResponse } from "next/server";
import { labAllowed } from "@/lib/lab";
import { loadProjectLens } from "@/lib/projectlens-data";

export const dynamic = "force-dynamic";

// Projects with study economics for /tools/projects (Decision Lab: owner only until the flag is on). Database only, no model cost.
export async function GET() {
  if (!(await labAllowed("lenses"))) return NextResponse.json({ error: "This tool is not open yet." }, { status: 403 });
  try {
    return NextResponse.json(await loadProjectLens(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[project-lens] failed:", String(e).slice(0, 200));
    return NextResponse.json({ error: "The project data could not be loaded." }, { status: 503 });
  }
}
