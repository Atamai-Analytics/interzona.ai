import { test } from "node:test";
import assert from "node:assert/strict";
import { isoDay } from "../src/lib/iso-day.ts";

test("isoDay keeps the year for database dates, text and missing values", () => {
  assert.equal(isoDay(new Date(2026, 10, 6)), "2026-11-06");
  assert.equal(isoDay("2026-11-06T00:00:00.000Z"), "2026-11-06");
  assert.equal(isoDay(null), "");
});
