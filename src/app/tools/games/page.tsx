import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GamesApp } from "@/components/risk/GamesApp";
import { labAllowed } from "@/lib/lab";

export const metadata: Metadata = { title: "Strategy games | Interzona", robots: { index: false, follow: false } };

export default async function GamesPage() {
  if (!(await labAllowed())) notFound();
  return <GamesApp />;
}
