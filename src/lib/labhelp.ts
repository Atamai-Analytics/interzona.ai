// "How it works" text and a worked example for each Decision Lab tool, shown on the tool and on its card at /tools/lab. The figures in the examples are
// calculated here by the tools' own code, so they always match what the tool shows. All example inputs are made up.
import { controlledUsd, expectedLoss, startState as supplyStart, writeLens as writeSupply, type Assume } from "./supplylens.ts";
import { breakevenP, money, projectEv, START_FIXED, START_SHARE, startState as projectStart, viewText, writeLens as writeProject } from "./projectlens.ts";
import { choices, pct, portfolio, START as EXPLORE, usdm, writeInputs as writeExplore } from "./explore.ts";
import { num, START as GAMES, twoPlayer, twoPlayerStatements, writeInputs as writeGames } from "./games.ts";
import type { ExpRow } from "./exposure.ts";

export type Help = {
  how: string[];
  example: { intro: string; steps: string[]; lesson: string; table?: { head: string[]; rows: string[][] }; href: string; link: string };
};
export type Tool = "supply" | "projects" | "explore" | "games";
const url = (path: string, fill: (q: URLSearchParams) => void, first: Record<string, string> = {}) => { const q = new URLSearchParams(first); fill(q); return `${path}?${q}`; };

function supply(): Help {
  const a: Assume = { q: 0.2, s: 0.25, m: 1 }, imports = 200, share = 65, row = { imports_usd_m: imports, controlled_share_pct: share } as ExpRow;
  const controlled = controlledUsd(row, "2024"), loss = expectedLoss(imports, share / 100, a);
  const small = { imports: 40, share: 0.9, a: { q: 0.2, s: 0, m: 10 } }, smallLoss = expectedLoss(small.imports, small.share, small.a);
  const st = { ...supplyStart(), lens: "loss" as const, all: a };
  return {
    how: [
      "Pick an importing country. For each mineral, the tool takes what the country spends on imports a year and how much of that comes from suppliers that restrict exports. Those figures are real data.",
      "You add three assumptions: the chance that restricted supply is cut, how much could be replaced in time, and what each missing dollar of input costs the economy.",
      "Expected loss multiplies them together. The other buttons rank the same minerals by restricted dollars, by dollars under a ban or quota, or by the exposure score, which ignores size.",
    ],
    example: {
      intro: `A country imports ${usdm(imports)} of a mineral a year, and ${share}% comes from suppliers that restrict exports.`,
      steps: [
        `Restricted supply: ${usdm(imports)} × ${share}% = ${usdm(controlled)}.`,
        `You think there is a ${pct(a.q)} chance of a cut: ${usdm(controlled)} × ${pct(a.q)} = ${usdm(controlled * a.q)}.`,
        `You could replace ${pct(a.s)} in time, so ${pct(1 - a.s)} is lost: ${usdm(loss)} a year.`,
        `Now a small mineral: ${usdm(small.imports)} of imports, ${pct(small.share)} restricted, the same chance of a cut, nothing replaceable, and US$${small.a.m} of output lost per missing dollar. Expected loss: ${usdm(smallLoss)}.`,
      ],
      lesson: "The smaller import carries the larger loss, because it cannot be replaced and industry depends on it more. The last assumption often matters most.",
      href: url("/tools/exposure", (q) => writeSupply(q, st), { c: "USA" }), link: "Try the first set of assumptions on real United States data",
    },
  };
}

function projects(): Help {
  const list = [{ n: "Project A", npv: 1000, capex: 800, p: 0.1 }, { n: "Project B", npv: 400, capex: 200, p: 0.4 }].map((x) => ({ ...x, s: START_FIXED + START_SHARE * x.capex }));
  const [a, b] = list, ev = list.map((x) => projectEv(x.p, x.npv, x.s)), st = projectStart();
  st.p = { scoping: 0.1, pfs: 0.25, fs: 0.5, other: 0.1 };
  return {
    how: [
      "Each project's value (NPV) and building cost come from its latest published study. NPV is what the mine would be worth if everything went to plan, after paying to build it.",
      "You add two assumptions: the chance that the project reaches production, and what must be spent before the decision to build.",
      "Expected value is chance × NPV, less the early spending. Break-even chance is the early spending ÷ NPV: the odds needed just to get that money back.",
    ],
    example: {
      intro: `Two projects. The early spending is US$${START_FIXED}m plus ${pct(START_SHARE)} of the building cost.`,
      steps: [
        `A: ${pct(a.p)} × ${money(a.npv)} − ${money(a.s)} = ${money(ev[0])}.`,
        `B: ${pct(b.p)} × ${money(b.npv)} − ${money(b.s)} = ${money(ev[1])}.`,
      ],
      table: { head: ["", a.n, b.n], rows: [
        ["Headline NPV", money(a.npv), money(b.npv)], ["Building cost", money(a.capex), money(b.capex)], ["Your chance of production", pct(a.p), pct(b.p)], ["Expected value", money(ev[0]), money(ev[1])],
        ["Break-even chance", viewText(breakevenP(a.npv, a.s), "breakeven"), viewText(breakevenP(b.npv, b.s), "breakeven")], ["NPV per capex dollar", viewText(a.npv / a.capex, "ratio"), viewText(b.npv / b.capex, "ratio")]] },
      lesson: "A looks better on headline value, but B is worth more once the odds are counted. A still needs the lower chance to break even, so the question you ask decides which one wins.",
      href: url("/tools/projects", (q) => writeProject(q, st)), link: "Try it on real projects, with odds of 10% for scoping studies, 25% for PFS and 50% for FS",
    },
  };
}

function explore(): Help {
  const x = { ...EXPLORE, p: 0.1, v: 200, d: 8, k: 2, sens: 0.9, fpr: 0.3, n: 10, rho: 0.3 }, c = choices(x), f = portfolio(x), real = 100 * x.p, hit = real * x.sens, wrong = (100 - real) * x.fpr;
  return {
    how: [
      "You enter the chance that a target is a real discovery, what a discovery is worth, and what the drilling and the survey cost.",
      "You also say how good the survey is: how often it flags a real discovery, and how often it wrongly flags barren ground. The tool works out how far a good or bad result should move your odds.",
      "It then compares three choices on average result: survey first, drill now or walk away. The right-hand side shows how likely it is that every target in a set fails.",
    ],
    example: {
      intro: `A target has a ${pct(x.p)} chance of being a discovery worth ${usdm(x.v)}. Drilling costs ${usdm(x.d)} and a survey ${usdm(x.k)}. The survey flags ${pct(x.sens)} of real discoveries and ${pct(x.fpr)} of barren targets.`,
      steps: [
        `Drill now: ${pct(x.p)} × ${usdm(x.v)} − ${usdm(x.d)} = ${usdm(c.drill)} on average.`,
        `Picture 100 targets like this: ${num(real)} are real and ${num(100 - real)} are barren. The survey flags ${num(hit)} real ones and ${num(wrong)} barren ones.`,
        `So ${num(hit)} of ${num(hit + wrong)} flagged targets are real: a good result lifts the odds from ${pct(x.p)} to ${pct(c.postPos)}. A bad result cuts them to ${pct(c.postNeg)}, too low to drill.`,
        `Survey first, then drill only if it is flagged: ${usdm(c.survey)} on average after paying for the survey. That is ${usdm(c.survey - c.drill)} better than drilling now.`,
        `With ${x.n} such targets, the chance that all fail is ${pct(f.failAlone)} if they are unrelated, and ${pct(f.fail)} if they share some geology (a link of ${x.rho}).`,
      ],
      lesson: `The survey earns its cost by stopping you from drilling poor targets. It is worth paying up to ${usdm(c.voi)} for it here.`,
      href: url("/tools/explore", (q) => writeExplore(q, x)), link: "Open the tool with these numbers",
    },
  };
}

function games(): Help {
  const one = { ...GAMES, v1: 9 }, both = { ...one, v2: 9 }, g = twoPlayer(both).pay, s = (x: typeof GAMES) => twoPlayerStatements(x)[0];
  return {
    how: [
      "Two sides want the same thing. Each can push hard (restrict exports, or bid hard) or give way. You enter what winning is worth to each side, and what a conflict would cost it.",
      "If one pushes and the other gives way, the pusher takes its whole prize. If both give way, each gets half its prize. If both push, take the cost of the conflict off the prize: each gets half of what is left, which can be a loss.",
      "An outcome is stable when neither side would do better by changing its choice alone. Only the ratio of prize to cost matters, so any scale works.",
    ],
    example: {
      intro: `Two countries can each restrict exports or keep supplying. The prize is worth ${GAMES.v1} to each, and a conflict would cost each ${GAMES.c1}.`,
      steps: [
        `Start: ${s(GAMES)}`,
        `Raise ${GAMES.a}'s prize to ${one.v1}. ${s(one)} ${GAMES.a}'s prize is now worth more than a conflict costs, so its threat is believable.`,
        `Raise ${GAMES.b}'s prize to ${both.v2} as well. ${s(both)} Each gets ${num(g.a[0][0])}, against ${num(g.a[1][1])} if neither had.`,
      ],
      lesson: "What matters is whether the prize is bigger than the cost of a conflict. When it is for both sides, both push and both lose out.",
      href: url("/tools/games", (q) => writeGames(q, one)), link: `Open the tool at the second step, with ${GAMES.a}'s prize at ${one.v1}`,
    },
  };
}

export const HELP: Record<Tool, Help> = { supply: supply(), projects: projects(), explore: explore(), games: games() };
