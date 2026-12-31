"use client";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";

// The app's one "I'm working" sign, made from the Interzona mark (a brush-drawn trilobite): a teal light runs from head to tail while
// something is loading or being worked out. Styles are in globals.css (.wk-*). Use:
//   WorkingLine   a line of text with the mark beside it (chat, small areas)
//   WorkingPanel  the larger mark in the space where results will appear
//   BusyLabel     inside the button that was pressed (a simplified head and five body segments; the brushwork is too fine at that size)
// WorkingStrip (in the root layout) runs along the top of the screen while any of these is showing, and while a page change is under way.
// If none of the marks is on screen (a narrow window stacks the columns, or the reader has scrolled), a small one appears at the top.

let showing = 0;
const listeners = new Set<() => void>();
const change = (by: number) => { showing += by; listeners.forEach((f) => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

function useShowing() {
  useEffect(() => { change(1); return () => change(-1); }, []);
}

/** Whole seconds since this component appeared. */
function useSeconds() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => setS(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(t);
  }, []);
  return s;
}

function Mark({ width }: { width: number }) {
  return <span className="wk-mark" style={{ width }} aria-hidden="true" />;
}

/** `after`: show the seconds counter once this many seconds have passed. */
export function WorkingLine({ label, after = 3, className = "" }: { label: string; after?: number; className?: string }) {
  useShowing();
  const s = useSeconds();
  return (
    <span className={`flex items-center gap-3 text-sm text-gray-200 print:hidden ${className}`}>
      <Mark width={44} />
      <span role="status">{label}</span>
      {s >= after && <span className="tabular-nums text-xs text-gray-400" aria-hidden="true">{s} s</span>}
    </span>
  );
}

/** `slow`: a note shown after 6 seconds where the first load is known to take a while. */
export function WorkingPanel({ label, className = "", light = false, slow }: { label: string; className?: string; light?: boolean; slow?: string }) {
  useShowing();
  const s = useSeconds();
  return (
    <span className={`flex flex-col items-center justify-center gap-2 py-8 text-center text-sm print:hidden ${light ? "wk-light text-gray-700" : "text-gray-200"} ${className}`}>
      <Mark width={132} />
      <span role="status">{label}</span>
      <span className={`h-4 tabular-nums text-xs ${light ? "text-gray-500" : "text-gray-400"}`} aria-hidden="true">{s >= 3 ? `${s} s` : ""}</span>
      {slow && s >= 6 && <span className={`text-xs ${light ? "text-gray-500" : "text-gray-400"}`}>{slow}</span>}
    </span>
  );
}

export function BusyLabel({ children }: { children: ReactNode }) {
  useShowing();
  return (
    <span className="wk-busy inline-flex items-center gap-2">
      <svg className="wk-mini" viewBox="0 0 34 20" width="31" height="18" aria-hidden="true">
        <path d="M9 2.5C-.5 4 -.5 16 9 17.5C5.5 13 5.5 7 9 2.5Z" fill="currentColor" />
        {[5.2, 4.6, 3.9, 3.1, 2.2].map((h, i) => {
          const x = 12.5 + i * 4.3;
          return (
            <path key={h} className="wk-seg" style={{ animationDelay: `${((i + 1) * 0.13).toFixed(2)}s` }}
              d={`M${x} ${10 - h}q1.8 ${h} 0 ${2 * h}M${x} ${10 - h}l2.2 -2.8M${x} ${10 + h}l2.2 2.6`} />
          );
        })}
      </svg>
      <span>{children}</span>
    </span>
  );
}

/** True from a click on a link to another page of the app until that page is on screen. */
function usePageChange() {
  const pathname = usePathname();
  const [from, setFrom] = useState<string | null>(null);
  useEffect(() => {
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { clearTimeout(giveUp); setFrom(null); };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname === window.location.pathname) return;
      setFrom(window.location.pathname);
      clearTimeout(giveUp);
      giveUp = setTimeout(stop, 20000); // a page that never arrives must not leave the strip running
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("pageshow", stop); // coming back with the browser's Back button
    return () => { clearTimeout(giveUp); document.removeEventListener("click", onClick, true); window.removeEventListener("pageshow", stop); };
  }, []);
  return from !== null && from === pathname;
}

const onScreen = (e: Element) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left < window.innerWidth && r.right > 0;
};

/** What is being worked on, when no mark is in view; otherwise nothing. */
function WorkingFloat() {
  const [label, setLabel] = useState<string | null>(null);
  useEffect(() => {
    const look = () => {
      if ([...document.querySelectorAll(".wk-mark:not(.wk-float .wk-mark)")].some(onScreen)) return setLabel(null);
      const named = document.querySelector(".wk-mark:not(.wk-float .wk-mark) + [role=status]") ?? document.querySelector(".wk-busy");
      setLabel(named?.textContent?.replace(/…$/, "") || "Working");
    };
    const first = setTimeout(look, 200); // very short steps do not flash
    const t = setInterval(look, 300);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  if (!label) return null;
  return (
    <div className="wk-float pointer-events-none fixed left-1/2 top-3 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-3 rounded-full border border-gray-700 bg-gray-950 px-4 py-2 text-sm text-gray-200 shadow-lg print:hidden" aria-hidden="true">
      <Mark width={56} />
      <span className="truncate">{label}</span>
    </div>
  );
}

export function WorkingStrip() {
  const n = useSyncExternalStore(subscribe, () => showing, () => 0);
  const moving = usePageChange();
  if (n === 0 && !moving) return null;
  return (
    <>
      <div className="wk-strip print:hidden" aria-hidden="true"><i /></div>
      {n > 0 && <WorkingFloat />}
    </>
  );
}
