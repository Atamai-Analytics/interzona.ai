import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectLensApp } from "@/components/risk/ProjectLensApp";
import { labAccess } from "@/lib/lab";

export const metadata: Metadata = { title: "Project lens | Interzona", robots: { index: false, follow: false } };

export default async function ProjectLensPage() {
  const access = await labAccess();
  if (!access) notFound();
  return <ProjectLensApp fullLab={access === "all"} />;
}
