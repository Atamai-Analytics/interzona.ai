import type { Metadata } from "next";
import { GapsApp } from "@/components/risk/GapsApp";

export const metadata: Metadata = { title: "Capacity gaps | Interzona", robots: { index: false, follow: false } };

export default function CapacityGapsPage() {
  return <GapsApp />;
}
