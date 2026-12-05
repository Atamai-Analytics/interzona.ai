import type { Metadata } from "next";
import { HeatMapApp } from "@/components/risk/HeatMapApp";

export const metadata: Metadata = { title: "Exposure heat map | Interzona", robots: { index: false, follow: false } };

export default function ExposureHeatMapPage() {
  return <HeatMapApp />;
}
