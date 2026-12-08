import type { Metadata } from "next";
import { MonteCarloApp } from "@/components/risk/MonteCarloApp";

export const metadata: Metadata = { title: "Monte Carlo supply simulator | Interzona", robots: { index: false, follow: false } };

export default function MonteCarloPage() {
  return <MonteCarloApp />;
}
