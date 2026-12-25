// Tests for the Decision Lab "How it works" examples (src/lib/labhelp.ts): the figures quoted, and that each example link opens with the example's inputs.
// Run: node --test tests/labhelp.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { HELP } from "../src/lib/labhelp.ts";
import { readLens as readSupply } from "../src/lib/supplylens.ts";
import { readLens as readProject } from "../src/lib/projectlens.ts";
import { choices, readInputs as readExplore } from "../src/lib/explore.ts";
import { readInputs as readGames, twoPlayer } from "../src/lib/games.ts";

const text = (k: keyof typeof HELP) => { const e = HELP[k].example; return [e.intro, ...e.steps, e.lesson, ...(e.table?.rows.flat() ?? [])].join(" "); };
const q = (k: keyof typeof HELP) => new URL(HELP[k].example.href, "http://x").searchParams;
test("supply example (hand-worked: 200 x 65% x 20% x 75% = 19.5; 40 x 90% x 20% x 10 = 72)", () => {
  assert.match(text("supply"), /= US\$130m.*= US\$26m.*75% is lost: US\$19\.5m a year.*Expected loss: US\$72m/); assert.equal(q("supply").get("c"), "USA");
  assert.deepEqual(readSupply(q("supply"))!.all, { q: 0.2, s: 0.25, m: 1 }); assert.equal(readSupply(q("supply"))!.lens, "loss");
});
test("project example (hand-worked: 100 - 44 = 56; 160 - 26 = 134; 4.4% and 6.5%; 1.25 and 2)", () => {
  assert.match(text("projects"), /10% × US\$1\.00bn − US\$44\.0m = US\$56\.0m.*40% × US\$400m − US\$26\.0m = US\$134m.*4\.4% 6\.5%.*1\.25 2\.00/);
  assert.deepEqual(readProject(q("projects")).p, { scoping: 0.18, pfs: 0.25, fs: 0.4, other: 0.18 });
});
test("exploration example (hand-worked: 9 of 36 = 25%; 0.36 x (50 - 8) - 2 = 13.12; 0.9^10 = 35%)", () => {
  const t = text("explore"); assert.match(t, /= US\$12m on average.*flags 9 real ones and 27 barren ones.*9 of 36 flagged.*from 10% to 25%.*US\$13\.1m on average.*US\$1\.1m better.*35% if they are unrelated/); assert.match(t, /up to US\$3\.1m/);
  assert.equal(choices(readExplore(q("explore"))).best, "survey");
});
test("games example (hand-worked: (9 - 5) / 2 = 2 against 9 / 2 = 4.5)", () => {
  assert.match(text("games"), /Start: Two outcomes are stable.*One outcome is stable: Country A restricts exports, Country B keeps supplying.*both sides choose to restrict exports\. Each gets 2, against 4\.5/);
  assert.equal(twoPlayer(readGames(q("games"))).pure.length, 1);
});
