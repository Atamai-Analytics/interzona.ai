import Link from "next/link";
import { TOOL_GROUPS } from "@/lib/tools";

/** The grouped tools, on the front page (with a line about each) and in the Tools menu (names only). */
export function ToolList({ compact, onSnapshot }: { compact?: boolean; onSnapshot: () => void }) {
  const Heading = compact ? "p" : "h2";
  return (
    <div className={compact ? "grid grid-cols-2 gap-5 lg:grid-cols-4" : "grid gap-6 sm:grid-cols-2 lg:grid-cols-4"}>
      {TOOL_GROUPS.map((g) => (
        <section key={g.title}>
          <Heading className="mb-1 text-base font-semibold text-gray-100">{g.title}</Heading>
          {g.tools.map((t) => {
            const body = (
              <>
                <span className="block text-sm font-medium text-teal-100 group-hover:underline">{t.title}</span>
                {!compact && <span className="mt-0.5 block text-xs leading-relaxed text-gray-400">{t.text}</span>}
              </>
            );
            return t.href ? (
              <Link key={t.title} href={t.href} className="group block py-2">{body}</Link>
            ) : (
              <button key={t.title} type="button" data-close onClick={onSnapshot} className="group block w-full py-2 text-left">{body}</button>
            );
          })}
        </section>
      ))}
    </div>
  );
}
