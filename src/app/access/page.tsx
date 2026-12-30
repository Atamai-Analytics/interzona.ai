import type { Metadata } from "next";
import { AccessForm } from "@/components/AccessForm";
import { askForInvitation, CONTACT_EMAIL } from "@/lib/contact";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in | Interzona", robots: { index: false, follow: false } };

const MESSAGES: Record<string, string> = {
  invalid: "That invitation link is not valid. Please check you copied the whole link, or ask for a new one.",
  expired: "This invitation has expired. Please ask for a new link.",
  revoked: "This invitation is no longer active. Please contact the person who invited you.",
  slow_down: "Too many attempts from this connection. Please wait a while and try again.",
  unavailable: "Invitations are temporarily unavailable. Please try again in a few minutes.",
};

const POINTS = [
  ["Find places to explore", "Search deposits, samples and drill holes, and map what stands out."],
  ["See who controls supply", "Trace owners, refiners and export limits, and test what happens if one stops."],
  ["Test a project or deal", "Check whether a project survives a price war, and who holds the power in an agreement."],
];
// Rounded down and written here, so that this public page never reads the database. True on 29 December 2026; they only grow.
const FIGURES = [["500,000+", "mineral sites"], ["12 million+", "samples"], ["590,000+", "drill holes"], ["900+", "documents"]];

export default async function Access({ searchParams }: { searchParams: Promise<{ invite?: string; next?: string }> }) {
  const sp = await searchParams;
  const notice = sp.invite ? (MESSAGES[sp.invite] ?? MESSAGES.invalid) : null;
  // Only same-site paths, so the sign-in page cannot be used to send someone elsewhere.
  const next = sp.next && /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(sp.next) ? sp.next : "/";
  return (
    <div className="min-h-dvh bg-gray-950 text-gray-300">
      <header className="relative flex items-center justify-between border-b border-gray-800 px-4 py-2 md:px-6">
        <p className="flex items-center gap-2 font-semibold text-gray-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/interzona-mark.png" alt="" width={40} height={40} className="h-10 w-10" />
          Interzona
        </p>
        <details open={next !== "/"} className="text-sm">
          <summary className="cursor-pointer select-none rounded-md px-3 py-2 hover:bg-gray-800">Team sign-in</summary>
          <div className="absolute right-3 top-full z-10 mt-1 w-72 rounded-lg border border-gray-700 bg-gray-900 px-4 pb-4 shadow-xl">
            <AccessForm next={next} />
          </div>
        </details>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-10 md:px-6">
        {notice && <p role="alert" className="mt-6 max-w-2xl rounded-md border border-amber-700/60 bg-amber-950/40 p-3 text-sm text-amber-200">{notice}</p>}
        <div className="grid items-center gap-8 py-10 md:py-16 lg:grid-cols-[1fr_1.15fr] lg:gap-12">
          <div>
            <h1 className="text-balance text-3xl font-semibold leading-tight text-gray-100 md:text-4xl">Know where critical minerals are, and who controls them</h1>
            <p className="mt-3 max-w-xl">
              Ask a question in plain English. The Interzona Critical Minerals AI Platform answers from geological surveys, company accounts, trade records and policy documents, and shows its sources.
            </p>
            <p className="mt-5 max-w-xl text-sm text-gray-400">This is a prototype, open by invitation. Already invited? Use the personal link you were sent.</p>
            {CONTACT_EMAIL && (
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <a href={askForInvitation(CONTACT_EMAIL)} className="rounded-md bg-gray-100 px-4 py-2 font-medium text-gray-900 hover:bg-white">Ask for an invitation</a>
                <span className="text-gray-400">or write to <span className="select-all break-all text-gray-200">{CONTACT_EMAIL}</span></span>
              </div>
            )}
          </div>
          {/* A real screen of the app (the question box of the front page); take it again when that page changes. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/front-page.png" alt="The platform's front page: a question box with four example questions" width={1104} height={528} className="h-auto w-full rounded-xl border border-gray-700" />
        </div>
        <div className="grid gap-6 border-t border-gray-800 py-8 md:grid-cols-3 md:gap-8">
          {POINTS.map(([title, text]) => (
            <section key={title}>
              <h2 className="font-semibold text-gray-100">{title}</h2>
              <p className="mt-1 text-sm text-gray-400">{text}</p>
            </section>
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-x-12 gap-y-5 border-t border-gray-800 py-7 sm:flex sm:flex-wrap">
          {FIGURES.map(([figure, label]) => (
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs text-gray-400">{label}</dt>
              <dd className="text-xl font-semibold text-gray-100">{figure}</dd>
            </div>
          ))}
        </dl>
        <p className="border-t border-gray-800 pt-4 text-xs text-gray-400">
          <a href="/credits" className="underline">Data sources and credits</a>
        </p>
      </main>
    </div>
  );
}
