"use client";

import { useState } from "react";

/** A number box that keeps what is typed and only passes on valid values; shows red while the text is not usable. */
export function Num({ value, onChange, max, label, scale = 1, width = "w-12" }: { value: number | null; onChange: (v: number) => void; max: number; label: string; scale?: number; width?: string }) {
  const shown = value === null ? "" : String(Math.round(value * scale * 1000) / 1000);
  const [text, setText] = useState<string | null>(null);
  const good = (t: string) => t.trim() !== "" && Number.isFinite(+t) && +t >= 0 && +t <= max;
  return <input aria-label={label} inputMode="decimal" value={text ?? shown} onBlur={() => setText(null)}
    onChange={(e) => { setText(e.target.value); if (good(e.target.value)) onChange(+e.target.value / scale); }}
    className={`${width} rounded border bg-gray-900 px-1 py-0.5 text-right tabular-nums ${text !== null && !good(text) ? "border-red-600" : "border-gray-700"}`} />;
}
