import type { Metadata } from "next";
import { PriceWarApp } from "@/components/risk/PriceWarApp";

export const metadata: Metadata = { title: "Price-war test | Interzona", robots: { index: false, follow: false } };

export default function PriceWarPage() {
  return <PriceWarApp />;
}
