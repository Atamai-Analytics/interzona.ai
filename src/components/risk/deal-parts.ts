import type { Basis } from "@/lib/deals";

// Shared by the two halves of the deal check: DealsApp.tsx (the eight deals) and OwnDeal.tsx (the visitor's own).

export type Data = {
  output: Record<string, { year: number; t: Record<string, number> }>; imports: Record<string, { period: string; from: { country: string; share: string }[] }>;
  prices: Record<string, { v: number; month: string; monthly: boolean }>; credits: string[];
};
export const QUESTIONS = [
  ["first", "Who goes first?", "The side that acts first carries the risk that the other does not follow."],
  ["firm", "Are the promises firm?", "Firm means the text says a side must do it, not that it intends to."],
  ["exit", "How can a side get out?", "Easy exits make promises worth less; slow ones lock both sides in."],
  ["check", "Can the promises be checked?", "A promise nobody can measure is easy to break."],
  ["other", "Who has other options?", "The side with better options has more bargaining power. This is our judgement."],
] as const;
export const BASIS: Record<Basis, { mark: string; short: string; long: string }> = {
  text: { mark: "●", short: "Agreement text", long: "We read the agreement's own text, or a published copy of it." },
  company: { mark: "◐", short: "Company documents", long: "We read the company's description of its own contract, not the contract." },
  "second-hand": { mark: "○", short: "Second-hand", long: "We read studies and reports about the contract, not the contract." },
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const day = (d: string) => { const [y, m, dd] = d.split("-"); return `${dd ? `${+dd} ` : ""}${MONTHS[+m - 1]} ${y}`; };
export const nameOf = (c: string) => (c === "Congo (Kinshasa)" ? "DR Congo" : c);
export const pct = (v: number) => (v === 0 ? "0%" : v < 1 ? `${v.toFixed(1)}%` : `${Math.round(v)}%`);
export const num = (v: number) => Math.round(v).toLocaleString("en-US");
export const box = "rounded border border-gray-800 bg-gray-900/50 p-3", th = "px-2 py-1 text-left font-medium";
