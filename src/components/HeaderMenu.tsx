"use client";

import { useEffect, useRef, useState } from "react";

/** A header button that opens a panel below it. Closes on a click elsewhere, on Escape, and when a link or [data-close] button inside is used. */
export function HeaderMenu({ label, className = "", panelClassName, children }: { label: string; className?: string; panelClassName: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    // Escape while typing in a form opened from the menu must not throw the text away.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !(e.target as Element).closest?.("form")) setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`whitespace-nowrap rounded-md px-3 py-2 text-sm ${className}`}>
        {label} <span aria-hidden className="text-xs">▾</span>
      </button>
      {open && (
        <div
          onClick={(e) => { if ((e.target as Element).closest("a, [data-close]")) setOpen(false); }}
          className={`absolute right-3 top-full z-40 mt-1 max-h-[80dvh] overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 p-4 text-left shadow-xl ${panelClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
