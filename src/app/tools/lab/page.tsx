import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HowItWorks } from "@/components/risk/HowItWorks";
import type { Tool } from "@/lib/labhelp";
import { labAccess } from "@/lib/lab";
import { DECISION_LAB_FOR_GUESTS } from "@/lib/flags";

export const metadata: Metadata = { title: "Decision Lab | Interzona", robots: { index: false, follow: false } };

const TOOLS: { key: Tool; href: string; name: string; ask: string; how: string; data: string }[] = [
  { key: "supply", href: "/tools/exposure?c=USA&v=loss", name: "Supply lens", ask: "What could a cut in supply cost an importing country?", how: "Real trade and export-restriction data, with your own chances of a cut. Opens on the United States; pick any importer.", data: "Data and your assumptions" },
  { key: "projects", href: "/tools/projects", name: "Project lens", ask: "Which mining projects are worth backing at your odds of success?", how: "Published study values for projects in development and exploration, weighed by your own chance that each one is built.", data: "Data and your assumptions" },
  { key: "explore", href: "/tools/explore", name: "Explore or wait", ask: "Is a survey worth its cost before you drill?", how: "Compares surveying first, drilling now and walking away, and shows how likely it is that every target in a set fails.", data: "Your assumptions only" },
  { key: "games", href: "/tools/games", name: "Strategy games", ask: "When does it pay to restrict exports or bid hard, and when to give way?", how: "Set the prize and the cost of a conflict for each side. Also shows the export bans governments have on record.", data: "Your assumptions, with a data panel" },
];

export default async function LabPage() {
  const access = await labAccess();
  if (!access) notFound();
  const tools = access === "all" ? TOOLS : TOOLS.filter((t) => t.key === "supply" || t.key === "projects");
  return (
    <div className="min-h-dvh bg-gray-950 text-gray-100">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-800 px-4 py-3">
        <Link href="/" className="text-sm text-gray-400 hover:text-gray-200">← Ask in chat</Link>
        <h1 className="text-lg font-semibold">Decision Lab</h1>
        <p className="text-xs text-gray-400">{access === "all" ? "Four" : "Two"} tools for testing a decision against your own assumptions.</p>
      </header>
      <main className="mx-auto max-w-5xl space-y-3 p-4">
        {!DECISION_LAB_FOR_GUESTS && <p className="text-xs text-gray-500">{access === "all" ? "This page is a preview: guests see only the two lenses, and only if you switch them on for their invitation." : "Preview: you are among the first to try these. Please tell us what is unclear or missing."}</p>}
        <div className="grid items-start gap-3 sm:grid-cols-2">{tools.map((t) => (
          <div key={t.key} className="min-w-0">
            <Link href={t.href} className="block rounded-t border border-gray-800 bg-gray-900/50 p-4 hover:border-lime-600 hover:bg-gray-900">
            <h2 className="font-medium text-lime-200">{t.name}</h2><p className="mt-1 text-sm">{t.ask}</p><p className="mt-2 text-xs text-gray-400">{t.how}</p><p className="mt-2 text-xs text-gray-300">{t.data}</p>
            </Link>
            <HowItWorks tool={t.key} className="rounded-t-none border-t-0" />
          </div>))}</div>
        <p className="text-xs text-gray-400">These are scenario tools, not forecasts or investment advice. Starting values you can edit are placeholders with no source.</p>
      </main>
    </div>
  );
}
