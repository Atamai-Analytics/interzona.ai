import type { Metadata } from "next";
import { CompareApp } from "@/components/risk/CompareApp";

export const metadata: Metadata = { title: "Policy and source comparison | Interzona", robots: { index: false, follow: false } };

export default function ComparePage() {
  return <CompareApp />;
}
