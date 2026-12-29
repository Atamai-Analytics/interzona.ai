// "Enter your own deal" on the deal check (/tools/deals): the pick-lists, the fixed weak-spot rules and the price arithmetic.
// Everything here runs in the visitor's browser. An entered deal is kept in that browser only: never send one to the server, the database or the AI.
// (Reading a contract is separate: contract.ts, where the visitor sees the text and agrees before it is sent.)
import type { Basis } from "./deals";

export const PICKS = {
  first: [["a", "{A}"], ["b", "{B}"], ["neither", "Neither, or both together"], ["unknown", "Not found"]],
  firm: [["both", "Firm on both sides"], ["a", "Mostly on {A}"], ["b", "Mostly on {B}"], ["conditions", "Firm only once conditions are met"], ["none", "Intentions only"], ["unknown", "Not found"]],
  exit: [["easy", "Easy: under a year's notice"], ["slow", "Slow: a year's notice or more"], ["agree", "Only if both agree"], ["event", "Only if something fails"], ["unknown", "Not found"]],
  check: [["yes", "Yes"], ["partly", "Partly"], ["no", "Hardly"], ["self", "Each side judges the other"], ["unknown", "Not found"]],
  other: [["a", "Mainly {A}"], ["b", "Mainly {B}"], ["both", "Both sides"], ["few", "Few on either side"], ["unknown", "Not found"]],
} as const;
export type Key = keyof typeof PICKS;
export const KEYS = Object.keys(PICKS) as Key[];
export type Codes = Record<Key, string>;
export type OwnTerm = { unit: string; market: number | null; floor: number | null; ceiling: number | null; share: number | null };
export type OwnDeal = { id: string; name: string; a: string; b: string; commodity: string; mineral: string; country: string; basis: Basis; codes: Codes; notes: Record<Key, { text: string; ref: string }>; term: OwnTerm };

export const pickLabel = (key: Key, code: string, a: string, b: string) => (PICKS[key].find(([c]) => c === code)?.[1] ?? "Not found").replace("{A}", a || "the first side").replace("{B}", b || "the second side");

/** Our reading of the eight deals in the same pick-lists. "a" is the side named first in the deal's name, "b" the other. */
export const CODED: Record<string, Codes> = {
  "us-dr-congo-2025": { first: "b", firm: "b", exit: "slow", check: "partly", other: "b" },
  "sicomines-2008": { first: "a", firm: "conditions", exit: "unknown", check: "no", other: "b" },
  "mp-materials-2025": { first: "b", firm: "both", exit: "unknown", check: "yes", other: "few" },
  "us-australia-2025": { first: "neither", firm: "none", exit: "easy", check: "partly", other: "both" },
  "us-indonesia-2026": { first: "b", firm: "b", exit: "easy", check: "self", other: "b" },
  "us-ukraine-2025": { first: "b", firm: "b", exit: "agree", check: "partly", other: "a" },
  "serra-verde-2026": { first: "b", firm: "both", exit: "event", check: "partly", other: "b" },
  "ngualla-2023": { first: "a", firm: "conditions", exit: "event", check: "yes", other: "b" },
};

/** {X} is the side that goes first, {Y} the other one. */
export type Rule = { id: string; when: (c: Codes) => boolean; text: string; ask: string };
const oneFirst = (c: Codes) => c.first === "a" || c.first === "b";
export const RULES: Rule[] = [
  { id: "first-easy-exit", when: (c) => oneFirst(c) && c.exit === "easy", text: "{X} goes first, and {Y} can leave at short notice.", ask: "What would {X} get back if {Y} left after {X} had acted?" },
  { id: "first-and-bound", when: (c) => oneFirst(c) && c.firm === c.first, text: "{X} goes first and also carries most of the firm promises.", ask: "Which promises by {Y} say “must”, with an amount and a date?" },
  { id: "first-few-options", when: (c) => oneFirst(c) && (c.other === "a" || c.other === "b") && c.other !== c.first, text: "{X} goes first, while {Y} has the other options.", ask: "Can {X} act in stages, each one waiting for a step by {Y}?" },
  { id: "firm-unchecked", when: (c) => ["a", "b", "both", "conditions"].includes(c.firm) && ["no", "self"].includes(c.check), text: "Some promises are firm, but there is no good way to check or enforce them.", ask: "Who measures each promise, and is there a neutral referee?" },
  { id: "conditions", when: (c) => c.firm === "conditions", text: "The firm promises only start once conditions are met.", ask: "Who decides whether the conditions are met, and what happens if they never are?" },
  { id: "event-exit", when: (c) => c.exit === "event", text: "The deal can end if something fails.", ask: "Which events count, who decides, and what does each side keep?" },
  { id: "nothing-binding", when: (c) => c.firm === "none", text: "Nothing in the deal is binding.", ask: "Which intentions have since been turned into signed contracts or money paid?" },
  { id: "no-way-out", when: (c) => c.exit === "agree", text: "Neither side can leave alone.", ask: "What can a side do if the other stops keeping its promises?" },
  { id: "locked-in", when: (c) => c.exit === "slow", text: "Both sides stay bound for a long time after giving notice.", ask: "Can the terms be reviewed if prices or laws change?" },
];
/** What to look for in the contract when an answer was not found. */
export const LOOK_FOR: Record<Key, string> = {
  first: "Look for dates and deadlines: which side has to pay, build or change a law before the other does anything?",
  firm: "Look for “shall” or “must”, against “intend”, “may” and “subject to available funds”.",
  exit: "Look for “termination”, “default”, “notice” and “conditions precedent”, often near the end.",
  check: "Look for reporting duties, audits, a joint committee, and “dispute settlement” or “arbitration”.",
  other: "This is rarely in the contract. Look at who else sells or buys the mineral, and whether either side may sign with others.",
};
export type Point = { id: string; text: string; ask: string; same: string[] };
export function weakSpots(d: Pick<OwnDeal, "a" | "b" | "codes">): Point[] {
  const x = d.codes.first === "b" ? d.b : d.a, y = d.codes.first === "b" ? d.a : d.b, fill = (s: string) => s.replaceAll("{X}", x).replaceAll("{Y}", y);
  return RULES.filter((r) => r.when(d.codes)).map((r) => ({ id: r.id, text: fill(r.text), ask: fill(r.ask), same: Object.keys(CODED).filter((id) => r.when(CODED[id])) }));
}

/** What the seller receives at one market price: at least the floor, less the buyer's share of any gain above the floor, and never more than the ceiling. */
export function received(price: number, t: OwnTerm): number {
  let v = t.floor !== null && price < t.floor ? t.floor : price;
  if (t.floor !== null && t.share !== null && price > t.floor) v = price - (t.share / 100) * (price - t.floor);
  return t.ceiling !== null ? Math.min(v, t.ceiling) : v;
}
export const hasTerm = (t: OwnTerm) => t.floor !== null || t.ceiling !== null;
export function problems(d: OwnDeal): string[] {
  const t = d.term, out: string[] = [];
  if (!d.name.trim()) out.push("Give the deal a name.");
  if (!d.a.trim() || !d.b.trim()) out.push("Name both sides.");
  else if (d.a.trim().toLowerCase() === d.b.trim().toLowerCase()) out.push("The two sides have the same name.");
  if (t.floor !== null && t.ceiling !== null && t.ceiling < t.floor) out.push("The highest price is below the floor.");
  if (t.share !== null && t.floor === null) out.push("The buyer's share of the gain needs a floor price to start from.");
  if (t.share !== null && t.share > 100) out.push("The buyer's share cannot be more than 100%.");
  return out;
}

export const MAX_DEALS = 20, MAX_FILE = 100_000;
export const blankDeal = (id: string): OwnDeal => ({ id, name: "", a: "", b: "", commodity: "", mineral: "", country: "", basis: "text", term: { unit: "$/t", market: null, floor: null, ceiling: null, share: null },
  codes: { first: "unknown", firm: "unknown", exit: "unknown", check: "unknown", other: "unknown" }, notes: { first: { text: "", ref: "" }, firm: { text: "", ref: "" }, exit: { text: "", ref: "" }, check: { text: "", ref: "" }, other: { text: "", ref: "" } } });
/** Tidies a deal read from a file or the browser, finished or not. Unknown codes become "not found", long text is cut, anything else is dropped; null when it is not an object. */
export function readDraft(raw: unknown, id: string): OwnDeal | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>, obj = (v: unknown) => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : ""), pos = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const d = blankDeal(id), codes = obj(r.codes), notes = obj(r.notes), t = obj(r.term);
  Object.assign(d, { name: str(r.name, 120), a: str(r.a, 60), b: str(r.b, 60), commodity: str(r.commodity, 60), mineral: str(r.mineral, 60), country: str(r.country, 60) });
  if (r.basis === "company" || r.basis === "second-hand") d.basis = r.basis;
  for (const k of KEYS) {
    if (PICKS[k].some(([c]) => c === codes[k])) d.codes[k] = codes[k] as string;
    d.notes[k] = { text: str(obj(notes[k]).text, 1000), ref: str(obj(notes[k]).ref, 120) };
  }
  d.term = { unit: str(t.unit, 20) || "$/t", market: pos(t.market), floor: pos(t.floor), ceiling: pos(t.ceiling), share: pos(t.share) };
  return d;
}
/** As readDraft, but only a finished deal will do: null when a name is missing or the prices do not fit together. */
export function readDeal(raw: unknown, id: string): OwnDeal | null {
  const d = readDraft(raw, id);
  return d && !problems(d).length ? d : null;
}
