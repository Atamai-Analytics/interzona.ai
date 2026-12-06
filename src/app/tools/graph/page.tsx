import type { Metadata } from "next";
import { GraphApp } from "@/components/graph/GraphApp";

export const metadata: Metadata = { title: "Knowledge graph | Interzona", robots: { index: false, follow: false } };

export default function GraphPage() {
  return <GraphApp />;
}
