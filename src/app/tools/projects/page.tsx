import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectLensApp } from "@/components/risk/ProjectLensApp";
import { labAllowed } from "@/lib/lab";

export const metadata: Metadata = { title: "Project lens | Interzona", robots: { index: false, follow: false } };

export default async function ProjectLensPage() {
  if (!(await labAllowed())) notFound();
  return <ProjectLensApp />;
}
