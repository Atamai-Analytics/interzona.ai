"use client";

import Link from "next/link";
import { useState } from "react";

export function BriefActions({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-3 px-4 pt-4 text-sm md:px-8 print:hidden">
      <Link href={`/tools/risk/simulator${code ? `?s=${code}` : ""}`} className="text-blue-700 hover:underline">← Back to the simulator</Link>
      <button onClick={() => window.print()} className="ml-auto rounded border border-gray-300 bg-white px-3 py-1 hover:bg-gray-50">Print or save as PDF</button>
      <button
        onClick={async () => { await navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
        className="rounded border border-gray-300 bg-white px-3 py-1 hover:bg-gray-50"
      >{copied ? "Link copied" : "Copy link"}</button>
    </div>
  );
}
