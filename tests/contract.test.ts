import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { CONSENT, check, findQuote, hideNames, parseReply, showNames, suggestionLabel, SYSTEM, tidy, toDeal, type Block } from "../src/lib/contract.ts";
import { KEYS, PICKS, problems } from "../src/lib/own-deal.ts";

const PAGES = ["Offtake Agreement between Red Hill Mining Limited and Blue Metals Inc.\nThe Seller shall deliver first concentrate by 1 March 2028.", "Either party may terminate on 90 days' written notice.\nThe price shall not be less than US$1,110 per tonne. The Buyer keeps 30% of any gain."];
const b = (text: string, ...quotes: string[]): Block => ({ text, quotes });

test("broken PDF lines become sentences", () => {
  assert.equal(tidy("The Seller shall de-\nliver ore\nby March.\nNext one\r\n\n\n\nArticle 2"), "The Seller shall deliver ore by March.\nNext one\n\nArticle 2");
});
test("names are hidden whatever their capitals or spacing, longest first, and put back", () => {
  const { pages, hidden } = hideNames(["RED HILL  MINING Limited sells. Red Hill buys. Redhill and Red Hills stay. Company A is a term."], ["Red Hill", "Red Hill Mining Limited", "red hill", "Absent Co"]);
  assert.equal(pages[0], "Company C sells. Company B buys. Redhill and Red Hills stay. Company A is a term.");
  assert.deepEqual(hidden.map((h) => h.count), [1, 1, 0]);
  assert.equal(showNames("Company C, Company B, Company A", hidden), "Red Hill Mining Limited, Red Hill, Company A");
  assert.equal(hideNames(["Costs $1.5 (net)"], ["$1.5 (net)"]).pages[0], "Costs Company A");
});
test("quotes are located by page, across breaks, or refused", () => {
  assert.equal(findQuote(PAGES, "Either party may  terminate on 90 days'"), 2); assert.equal(findQuote(PAGES, "by 1 March 2028. Either party"), 1);
  assert.equal(findQuote(["", PAGES[0]], "Offtake Agreement"), 2); assert.equal(findQuote(PAGES, "Either party may never leave"), null); assert.equal(findQuote(PAGES, "The"), null);
});
test("the reply is read line by line, with the quotes of every block that touches a line", () => {
  const items = parseReply([b("title: Offtake\nfirst: "), b("a | Article 2 | The seller delivers first.", "The Seller shall deliver"), b("\nexit: easy | 9 | Notice: 90 days\nnonsense: x\nfirst: b\nplain talk")]);
  assert.deepEqual(items.map((i) => [i.field, i.value, i.ref, i.quotes.length]), [["title", "Offtake", "", 0], ["first", "a", "Article 2", 1], ["exit", "easy", "9", 0]]);
  assert.equal(items[2].why, "Notice: 90 days");
});
const read = (blocks: Block[]) => check(parseReply(blocks), PAGES, []);
test("an answer counts only with a real quote and an allowed value", () => {
  const r = read([b("first: a | 2 | Seller first\n", "The Seller shall deliver first concentrate by 1 March 2028."), b("firm: both | 1 | made up\n", "Both parties shall be bound by everything."), b("exit: easy | 9 | no quote\n"), b("check: maybe | 3 | x\n", "Either party may terminate on 90 days' written notice."), b("other: unknown\n")]);
  assert.deepEqual(r.found.map((f) => [f.key, f.value, f.page]), [["first", "a", 1]]); assert.deepEqual(r.missing, ["firm", "exit", "check", "other"]);
});
test("a price counts only when the quote contains the number", () => {
  const q = "The price shall not be less than US$1,110 per tonne. The Buyer keeps 30% of any gain.";
  const r = read([b("unit: $/t\n"), b("floor: 1,110 | 5 | x\n", q), b("ceiling: 2000 | 5 | x\n", q), b("share: 30% | 5 | x\n", q)]);
  assert.deepEqual(r.found.map((f) => [f.key, f.value]), [["floor", "1110"], ["share", "30"]]); assert.equal(suggestionLabel(r.found[0], r), "1,110 $/t");
  assert.equal(read([b("floor: 110 | 5 | x\n", q)]).found.length, 0);
});
test("only the chosen answers reach the form, which still needs checking by the person", () => {
  const r = read([b("title: Red Hill offtake\nside_a: Red Hill\nside_b: Blue\nmineral: copper\nunit: $/t\n"), b("first: a | Art 2 | Seller first\n", "The Seller shall deliver first concentrate by 1 March 2028."), b("exit: easy | Art 9 | Notice\n", "Either party may terminate on 90 days' written notice.")]);
  const d = toDeal(r, new Set(["exit"]), "x", ["Copper"]);
  assert.equal(d.commodity, "Copper"); assert.equal(d.mineral, ""); assert.equal(d.codes.exit, "easy"); assert.equal(d.codes.first, "unknown"); assert.equal(d.notes.first.text, "");
  assert.equal(d.notes.exit.ref, "Art 9, page 2"); assert.match(d.notes.exit.text, /“Either party may terminate/); assert.deepEqual(problems(d), []);
  assert.equal(toDeal({ ...r, mineral: "Tellurium" }, new Set(), "x", ["Copper"]).mineral, "Tellurium");
});
test("the instructions offer exactly the form's answers", () => { for (const k of KEYS) for (const [c] of PICKS[k]) assert.ok(SYSTEM.includes(`${c} (`), `${k} ${c}`); });

test("the wording a visitor agrees to only changes together with its version", () => {
  const print = createHash("sha256").update(JSON.stringify([CONSENT.points, CONSENT.promise])).digest("hex").slice(0, 16);
  assert.deepEqual([CONSENT.version, print], ["2026-12-29", "df0c121c043a0cb6"]);
});
