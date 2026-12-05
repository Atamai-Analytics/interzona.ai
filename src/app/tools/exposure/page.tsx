import type { Metadata } from "next";
import { ExposureApp } from "@/components/risk/ExposureApp";

export const metadata: Metadata = { title: "Country exposure | Interzona", robots: { index: false, follow: false } };

export default function ExposurePage() {
  return <ExposureApp />;
}
