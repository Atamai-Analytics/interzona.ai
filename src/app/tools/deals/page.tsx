import type { Metadata } from "next";
import { DealsApp } from "@/components/risk/DealsApp";

export const metadata: Metadata = { title: "Deal check | Interzona", robots: { index: false, follow: false } };

export default function DealsPage() {
  return <DealsApp />;
}
