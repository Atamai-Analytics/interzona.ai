import type { Metadata } from "next";
import { RiskApp } from "@/components/risk/RiskApp";
import { labAccess } from "@/lib/lab";

export const metadata: Metadata = { title: "Supply risk | Interzona", robots: { index: false, follow: false } };

export default async function RiskPage() {
  return <RiskApp lab={await labAccess()} />;
}
