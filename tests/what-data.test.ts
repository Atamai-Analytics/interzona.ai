import assert from "node:assert/strict";
import test from "node:test";
import { WHAT_DATA } from "../src/lib/what-data.ts";

test("asking what data we hold for a place is recognised", () => {
  for (const q of ["What data do you have for Nova Scotia?", "what do you have on Finland?", "Any information on Nevada?", "What datasets cover Peru?"]) assert.ok(WHAT_DATA.test(q), q);
});

test("greetings and price questions are not", () => {
  for (const q of ["Hello there", "What is the lithium price today?", "Who owns Greenbushes?"]) assert.ok(!WHAT_DATA.test(q), q);
});
