// Who sees the Decision Lab. Run: node --experimental-strip-types --test tests/lab-level.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { labLevel } from "../src/lib/lab-level.ts";

test("only the owner sees everything while the flag is off", () => {
  assert.equal(labLevel({ owner: true, flag: false }), "all");
  assert.equal(labLevel({ owner: false, flag: false }), null);
  assert.equal(labLevel({ owner: false, flag: true }), "all");
});
test("a guest gets the two lenses only when their own active invitation has them switched on", () => {
  const g = (invite: { lenses?: boolean; active: boolean } | null) => labLevel({ owner: false, flag: false, invite });
  assert.equal(g({ lenses: true, active: true }), "lenses");
  assert.equal(g({ active: true }), null);
  assert.equal(g({ lenses: true, active: false }), null);
  assert.equal(g(null), null);
});
