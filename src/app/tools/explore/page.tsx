import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExploreApp } from "@/components/risk/ExploreApp";
import { labAllowed } from "@/lib/lab";

export const metadata: Metadata = { title: "Explore or wait | Interzona", robots: { index: false, follow: false } };

export default async function ExplorePage() {
  if (!(await labAllowed())) notFound();
  return <ExploreApp />;
}
