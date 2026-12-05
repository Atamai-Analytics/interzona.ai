import type { Metadata } from "next";
import Link from "next/link";
import { loadFlowNetwork, FLOW_CREDITS } from "@/lib/flownet";
import { buildBrief, decodeScenario } from "@/lib/flowbrief";
import { DEFAULT_PARAMS } from "@/lib/flowsim";
import { FlowBriefView } from "@/components/risk/FlowBriefView";
import { BriefActions } from "@/components/risk/BriefActions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Scenario brief | Interzona", robots: { index: false, follow: false } };

// One-page scenario brief for the rare-earth flow simulator. The scenario travels in the link (?s=, see src/lib/flowbrief.ts), so the same
// link always rebuilds the same brief from the current network.
export default async function BriefPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { s } = await searchParams;
  const sc = decodeScenario(s) ?? { year: 2025, ds: [{ country: "CHN", stage: "magnet", kind: "export_cut" as const, pct: 100 }], p: DEFAULT_PARAMS };
  const net = await loadFlowNetwork(sc.year);
  const brief = buildBrief(net, sc.ds, sc.p);
  return (
    <div className="min-h-screen bg-gray-100 print:bg-white">
      <BriefActions code={s ?? ""} />
      {!decodeScenario(s) && s && (
        <p className="mx-auto max-w-[820px] px-8 pt-2 text-sm text-red-700 print:hidden">That scenario link could not be read, so this brief shows the default scenario. <Link className="underline" href="/tools/risk/simulator">Open the simulator</Link>.</p>
      )}
      <FlowBriefView brief={brief} net={net} credits={FLOW_CREDITS} />
    </div>
  );
}
