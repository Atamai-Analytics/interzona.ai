import type { Metadata } from "next";
import { FlowSimApp } from "@/components/risk/FlowSimApp";

export const metadata: Metadata = { title: "Supply-chain simulator | Interzona", robots: { index: false, follow: false } };

export default function SimulatorPage() {
  return <FlowSimApp />;
}
