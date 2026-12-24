import type { Metadata } from "next";
import { ExposureApp } from "@/components/risk/ExposureApp";
import { labAllowed } from "@/lib/lab";

export const metadata: Metadata = { title: "Country exposure | Interzona", robots: { index: false, follow: false } };

export default async function ExposurePage() {
  return <ExposureApp lab={await labAllowed()} />;
}
