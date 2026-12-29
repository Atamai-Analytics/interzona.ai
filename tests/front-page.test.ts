import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { FRONT_EXAMPLES, TOOL_GROUPS } from "../src/lib/tools.ts";
import { askForInvitation, CONTACT_EMAIL } from "../src/lib/contact.ts";
import { DEMO_CARDS } from "../src/lib/demo-cards.ts";
import { classLabel, outlines, tenClass, topCountries } from "../src/lib/coverage-map.ts";

test("every example on the front page is a demo card, so its saved answer opens", () => {
  for (const t of FRONT_EXAMPLES) assert.ok(DEMO_CARDS.some((c) => c.title === t), t);
});

test("every tool link leads to a page that exists, once", () => {
  const hrefs = TOOL_GROUPS.flatMap((g) => g.tools).flatMap((t) => (t.href ? [t.href] : []));
  assert.equal(new Set(hrefs).size, hrefs.length);
  for (const h of hrefs) assert.ok(fs.existsSync(`src/app${h}/page.tsx`), h);
});

test("counts fall in the right colour class", () => {
  assert.deepEqual([0, 1, 9, 10, 999, 1000, 8_706_938].map(tenClass), [-1, 0, 0, 1, 2, 3, 6]);
  assert.equal(classLabel(2, false), "100–999");
  assert.equal(classLabel(6, true), "1,000,000 or more");
});

test("the map draws the world, without Antarctica", () => {
  const all = outlines(JSON.parse(fs.readFileSync("public/coverage-countries.geojson", "utf8")));
  const a3 = all.map((c) => c.a3);
  for (const c of ["AUS", "USA", "CAN", "SWE", "COD"]) assert.ok(a3.includes(c), c);
  assert.ok(!a3.includes("ATA") && all.every((c) => /^M[-\d L MZ]+Z$/.test(c.d)));
});

test("the largest countries are named in order, offshore left out", () => {
  const rows = [{ a3: "CAN", name: "Canada", v: 5 }, { a3: "OFF", name: "Offshore", v: 99 }, { a3: "USA", name: "United States of America", v: 9 }, { a3: "FRA", name: "France", v: 0 }];
  assert.equal(topCountries(rows, (r) => r.v, 5), "the USA and Canada");
});

test("the invitation button opens a ready-to-fill email to the public address", () => {
  const u = new URL(askForInvitation("hello@interzona.example"));
  assert.equal(u.protocol + u.pathname, "mailto:hello@interzona.example");
  assert.ok(u.searchParams.get("body")?.includes("\r\nOrganisation:\r\n") && !u.href.includes("+"));
  assert.ok(CONTACT_EMAIL === "" || (/^[^@\s]+@[^@\s]+\.[a-z]+$/.test(CONTACT_EMAIL) && !CONTACT_EMAIL.endsWith("example.com")));
});
