import type { Metadata } from "next";
import { ExposureApp } from "@/components/risk/ExposureApp";
import { labAccess } from "@/lib/lab";

export const metadata: Metadata = { title: "Country exposure | Interzona", robots: { index: false, follow: false } };

export default async function ExposurePage() {
  const access = await labAccess();
  return <ExposureApp lab={!!access} preview={access === "all"} />;
}
