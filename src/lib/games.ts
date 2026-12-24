// Strategy games (/tools/games, Decision Lab phase 4): the Hawk-Dove game for two named players, and for one large population of similar players.
// Pure code; every prize, cost and starting point is the reader's assumption. Maths as in the Decision Lab brief, section 9. For two named players the
// pure outcomes lead: the mixed one is unstable when players have distinct roles (Selten 1980). V / C as a share applies only to one large population.

/** Payoff to the row player. Order: Hawk, Dove. v = prize, c = cost of a conflict. */
export const hawkDove = (v: number, c: number): number[][] => [[(v - c) / 2, v], [0, v / 2]];
/** Chance that each side plays Hawk. */
export type Equilibrium = { x: number; y: number; kind: "pure" | "mixed" };
/** Every pure equilibrium, and the mixed one if there is one. a[i][j] pays the row player, b[i][j] the column player. Ties can have more. */
export function nash2x2(a: number[][], b: number[][], eps = 1e-12): Equilibrium[] {
  const out: Equilibrium[] = [];
  for (const i of [0, 1]) for (const j of [0, 1]) if (a[i][j] >= a[1 - i][j] - eps && b[i][j] >= b[i][1 - j] - eps) out.push({ x: 1 - i, y: 1 - j, kind: "pure" });
  const db = b[0][0] - b[0][1] - b[1][0] + b[1][1], da = a[0][0] - a[1][0] - a[0][1] + a[1][1];
  if (Math.abs(da) > eps && Math.abs(db) > eps) {
    const x = (b[1][1] - b[1][0]) / db, y = (a[1][1] - a[0][1]) / da;
    if (x > eps && x < 1 - eps && y > eps && y < 1 - eps) out.push({ x, y, kind: "mixed" });
  }
  return out;
}
/** Payoffs [player 1, player 2] by [player 1's move][player 2's move]. */
export function payoffs(v1: number, c1: number, v2: number, c2: number) {
  const a = hawkDove(v1, c1), h = hawkDove(v2, c2);
  return { a, b: [0, 1].map((i) => [0, 1].map((j) => h[j][i])) };
}
export const governmentGame = (v1: number, c1: number, v2: number, c2: number) => { const p = payoffs(v1, c1, v2, c2); return nash2x2(p.a, p.b); };

const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** Hawk share after some steps in one large population. */
export function replicator(v: number, c: number, x0 = 0.1, dt = 0.01, steps = 20000): number {
  let x = x0;
  for (let i = 0; i < steps; i++) x = clamp(x + dt * x * (1 - x) * ((v - x * c) / 2));
  return x;
}
/** Each side's Hawk share after some steps when the two sides have distinct roles. */
export function twoPopulation(v1: number, c1: number, v2: number, c2: number, x0: number, y0: number, dt = 0.01, steps = 20000): [number, number] {
  let x = x0, y = y0;
  for (let i = 0; i < steps; i++) { const gx = (v1 - y * c1) / 2, gy = (v2 - x * c2) / 2; x = clamp(x + dt * x * (1 - x) * gx); y = clamp(y + dt * y * (1 - y) * gy); }
  return [x, y];
}
/** A path for a chart: runs until it settles (or a cap), then returns about 120 evenly spaced points. Payoffs are scaled, so only their ratios matter and time has no units. */
function trace(step: (s: number[]) => number[], start: number[], settled: (s: number[]) => boolean): { t: number[]; y: number[][]; settled: boolean } {
  const all = [start]; let end = 0;
  while (all.length < 60_000 && !(end && all.length > end * 1.2)) { const s = step(all[all.length - 1]); all.push(s); if (!end && settled(s)) end = Math.max(all.length, 200); }
  const k = (all.length - 1) / 120, pick = Array.from({ length: 121 }, (_, i) => Math.round(i * k));
  return { t: pick.map((i) => i / 100), y: start.map((_, d) => pick.map((i) => all[i][d])), settled: end > 0 };
}

export type Style = "government" | "firm";
export type Inputs = { style: Style; a: string; b: string; v1: number; c1: number; v2: number; c2: number; x0: number; y0: number; v: number; c: number; h0: number };
export const START: Inputs = { style: "government", a: "Country A", b: "Country B", v1: 3, c1: 5, v2: 3, c2: 5, x0: 0.55, y0: 0.5, v: 3, c: 5, h0: 0.1 };
export const FIRM_NAMES = { a: "Company A", b: "Company B" };
export const WORDS: Record<Style, { hawk: string; dove: string; hawks: string; doves: string; ing: string }> = {
  government: { hawk: "Restrict exports", dove: "Keep supplying", hawks: "restricts exports", doves: "keeps supplying", ing: "restricting" },
  firm: { hawk: "Bid hard", dove: "Stand down", hawks: "bids hard", doves: "stands down", ing: "bidding hard" },
};

export function twoPlayer(x: Inputs) {
  const pay = payoffs(x.v1, x.c1, x.v2, x.c2), eq = governmentGame(x.v1, x.c1, x.v2, x.c2), m = Math.max(x.v1, x.c1, x.v2, x.c2) || 1;
  const near = (p: number) => p < 0.005 || p > 0.995;
  const path = trace(([p, q]) => twoPopulation(x.v1 / m, x.c1 / m, x.v2 / m, x.c2 / m, p, q, 0.01, 1), [x.x0, x.y0], ([p, q]) => near(p) && near(q));
  return { pay, eq, pure: eq.filter((e) => e.kind === "pure"), mixed: eq.find((e) => e.kind === "mixed") ?? null, tie: x.v1 === x.c1 || x.v2 === x.c2 || x.v1 === 0 || x.v2 === 0, path, end: path.y.map((s) => s[s.length - 1]) };
}
export function population(x: Inputs) {
  const m = Math.max(x.v, x.c) || 1, target = x.v === 0 && x.c === 0 ? null : x.c === 0 ? 1 : Math.min(1, x.v / x.c);
  const path = trace(([h]) => [replicator(x.v / m, x.c / m, h, 0.01, 1)], [x.h0], ([h]) => target !== null && Math.abs(h - target) < 0.005);
  /** Average payoff to each player once settled, and if nobody played Hawk. */
  const mean = target === null ? 0 : target < 1 ? (1 - target) * (x.v / 2) : (x.v - x.c) / 2;
  return { target, path, mean, peace: x.v / 2 };
}

// ---- wording ------------------------------------------------------------------------------------------------------------------------------------
export const pct = (v: number) => (v <= 0 ? "0%" : v < 0.005 ? "under 1%" : v > 0.995 && v < 1 ? "over 99%" : `${Math.round(v * 100)}%`);
export const num = (v: number) => String(+v.toFixed(2) + 0);
export const outcome = (e: { x: number; y: number }, x: Inputs) => { const w = WORDS[x.style]; return e.x === e.y ? (e.x === 1 ? `Both sides: ${w.hawk.toLowerCase()}` : `Both sides: ${w.dove.toLowerCase()}`) : `${x.a} ${e.x ? w.hawks : w.doves}, ${x.b} ${e.y ? w.hawks : w.doves}`; };

const said = (e: { x: number; y: number }, x: Inputs) => outcome(e, x).replace(/^Both sides: /, "both sides choose to ");

export function twoPlayerStatements(x: Inputs): string[] {
  const g = twoPlayer(x), w = WORDS[x.style], out: string[] = [], p = g.pure;
  if (g.tie && p.length > 1) out.push(`${p.length} outcomes are stable, partly because of a tie in the numbers: ${p.map((e) => outcome(e, x)).join("; ")}. Other mixes can be stable too.`);
  else if (p.length === 2) out.push(`Two outcomes are stable: either ${outcome(p[0], x)}, or the reverse. In each, one side yields. The game does not say which.`);
  else if (p.length === 1) out.push(`One outcome is stable: ${said(p[0], x)}.`);
  if (!g.tie && p.length === 1) {
    if (p[0].x === 1 && p[0].y === 1) out.push(`For each side the prize is worth more than a conflict costs, so ${w.ing} pays whatever the other does.${x.c1 > 0 && x.c2 > 0 ? ` Both end worse off than if neither did: ${num(g.pay.a[0][0])} against ${num(g.pay.a[1][1])} for ${x.a}, ${num(g.pay.b[0][0])} against ${num(g.pay.b[1][1])} for ${x.b}.` : ""}`);
    else { const [s, o] = p[0].x === 1 ? [x.a, x.b] : [x.b, x.a]; out.push(`Only ${s} has a prize worth more than a conflict costs it, so ${w.ing} pays for ${s} whatever ${o} does, and ${o} does best by yielding.`); }
  }
  if (g.mixed) out.push(`There is also a balancing point where ${x.a} ${w.hawks} ${pct(g.mixed.x)} of the time and ${x.b} ${pct(g.mixed.y)}. It is not a prediction: the smallest push away from it moves play to one side yielding.`);
  const [ex, ey] = g.end;
  if (g.path.settled) out.push(`From your starting points, play settles where ${said({ x: Math.round(ex), y: Math.round(ey) }, x)}.`);
  else out.push("From your starting points, play has not settled by the end of the chart. That happens on a balancing point or a tie.");
  return out;
}
export function populationStatements(x: Inputs): string[] {
  const p = population(x);
  if (p.target === null) return ["With no prize and no cost, nothing pushes the share either way."];
  const out = [p.target < 1 ? `The share that fights hard settles at ${pct(p.target)}, the prize divided by the cost of a conflict (${num(x.v)} / ${num(x.c)}), wherever it starts.` : "The prize is worth at least as much as a conflict costs, so in the end everyone fights hard."];
  if (p.target > 0) out.push(`When two meet, both fight hard ${pct(p.target ** 2)} of the time. The average result is ${num(p.mean)} each, against ${num(p.peace)} if nobody fought.`);
  return out;
}
export const LIMITS = [
  "The prizes, costs and starting points are your assumptions. The starting values are placeholders with no source, and only their ratios matter.",
  "The game is played by two sides that each make one choice at the same time, with no talks, alliances, retaliation or later rounds. Real disputes have all of these.",
  "The charts over time show how play would drift if each side slowly did more of what pays. Time has no units, so they say nothing about when.",
  "The share for many similar players does not apply to governments, which are not interchangeable.",
  "This is a scenario tool, not a forecast or investment advice.",
];
export const THEORY = ["Maynard Smith, J. and Price, G. R. (1973). The logic of animal conflict. Nature 246, 15-18.", "Selten, R. (1980). A note on evolutionarily stable strategies in asymmetric animal conflicts. Journal of Theoretical Biology 84, 93-101."];

// ---- history panel (OECD) -----------------------------------------------------------------------------------------------------------------------
/** Per year: country-mineral pairs (or countries, for one mineral) with a ban or quota on something other than scrap, with any ban or quota, and with any measure. */
export type HistoryRow = { mineral: string | null; year: number; ores: number; hard: number; any: number };
export type History = { rows: HistoryRow[]; minerals: { key: string; label: string }[]; countries: number; credit: string; from: number; to: number };
export function historyStatements(h: History, mineral: string | null): string[] {
  const r = h.rows.filter((q) => q.mineral === mineral), a = r[0], b = r.at(-1);
  if (!a || !b) return ["No measure is recorded for this mineral."];
  const what = mineral ? (n: number) => (n === 1 ? "1 country" : `${n} countries`) : (n: number) => `${n} country-mineral pairs`;
  return [`Bans or quotas in ${b.year}: ${what(b.hard)}, against ${a.hard} in ${a.year}. Leaving out bans that only cover scrap and waste: ${what(b.ores)}, against ${a.ores}.`];
}
export const HISTORY_LIMITS = [
  "Most recorded bans are on exporting scrap metal, not ores or refined products. One wide scrap ban counts under many minerals: those of Burundi, Kenya and Rwanda each added 20 pairs in 2010. A few product codes mix metal with scrap (manganese, gallium and germanium, for example); they are treated as scrap here.",
  "Counts follow the OECD's own classification. For example, it records Indonesia's nickel ore as under licence, not banned, from November 2021. Licences and taxes are not in either line; the table shows any measure.",
  "Only pairs with at least one recorded measure are counted, so these numbers are not the chance that a country restricts. They cannot be used to work out a prize or a cost for the game above.",
  "Some minerals share a product group in the data (gallium, germanium, indium and rhenium, for example), so one measure can count under several.",
];

// ---- page address: only values that differ from the start ------------------------------------------------------------------------------------------
type Key = Exclude<keyof Inputs, "style" | "a" | "b">;
export const BOUNDS: Record<Key, [number, number]> = { v1: [0, 1000], c1: [0, 1000], v2: [0, 1000], c2: [0, 1000], x0: [0.01, 0.99], y0: [0.01, 0.99], v: [0, 1000], c: [0, 1000], h0: [0.01, 0.99] };
export const NAME_MAX = 30;
export function writeInputs(q: URLSearchParams, x: Inputs) {
  for (const k of Object.keys(BOUNDS) as Key[]) if (x[k] === START[k]) q.delete(k); else q.set(k, String(x[k]));
  if (x.style === "firm") q.set("s", "firm"); else q.delete("s");
  const d = x.style === "firm" ? FIRM_NAMES : START;
  for (const k of ["a", "b"] as const) if (!x[k].trim() || x[k] === d[k]) q.delete(k); else q.set(k, x[k]);
}
export function readInputs(q: URLSearchParams): Inputs {
  const x: Inputs = q.get("s") === "firm" ? { ...START, style: "firm", ...FIRM_NAMES } : { ...START };
  for (const k of Object.keys(BOUNDS) as Key[]) { const t = q.get(k), v = t?.trim() ? +t : NaN; if (Number.isFinite(v) && v >= BOUNDS[k][0] && v <= BOUNDS[k][1]) x[k] = v; }
  for (const k of ["a", "b"] as const) { const t = q.get(k)?.trim().slice(0, NAME_MAX); if (t) x[k] = t; }
  return x;
}
/** Switch between governments and firms, keeping any names the reader has typed. */
export function setStyle(x: Inputs, style: Style): Inputs {
  const from = x.style === "firm" ? FIRM_NAMES : START, to = style === "firm" ? FIRM_NAMES : START;
  return { ...x, style, a: x.a === from.a ? to.a : x.a, b: x.b === from.b ? to.b : x.b };
}
