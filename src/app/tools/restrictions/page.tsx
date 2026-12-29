import type { Metadata } from "next";
import { RestrictionsApp } from "@/components/risk/RestrictionsApp";

export const metadata: Metadata = { title: "Restriction history | Interzona", robots: { index: false, follow: false } };

export default function RestrictionsPage() {
  return <RestrictionsApp />;
}
