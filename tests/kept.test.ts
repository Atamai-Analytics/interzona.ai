import test from "node:test";
import assert from "node:assert/strict";
import { makeKeeper, type Store } from "../src/lib/kept.ts";

function setup() {
  const db = new Map<string, string>(), jobs: (() => Promise<void>)[] = [], locks = new Set<string>();
  const clock = { t: 1000 };
  const store: Store = {
    get: async (k) => db.get(k) ?? null,
    set: async (k, v) => void db.set(k, v),
    lock: async (k) => (locks.has(k) ? false : (locks.add(k), true)),
  };
  const server = (s: Store = store) => makeKeeper(s, (w) => void jobs.push(w), () => clock.t);
  return { db, jobs, clock, store, server };
}

test("works a figure out once, and shares it with a new server", async () => {
  const { server } = setup();
  let n = 0;
  const load = async () => ++n;
  const a = server();
  assert.deepEqual(await Promise.all([a("k", 100, load), a("k", 100, load)]), [1, 1]);
  assert.equal(await server()("k", 100, load), 1);
  assert.equal(n, 1);
});

test("an old copy is served at once and refreshed afterwards by one server only", async () => {
  const { server, jobs, clock } = setup();
  let n = 0;
  const load = async () => ++n;
  const a = server(), b = server();
  await a("k", 100, load);
  clock.t += 500;
  assert.equal(await a("k", 100, load), 1);
  assert.equal(await b("k", 100, load), 1);
  assert.equal(jobs.length, 2);
  await Promise.all(jobs.map((j) => j()));
  assert.equal(n, 2);
  assert.equal(await a("k", 100, load), 2);
  assert.equal(await b("k", 100, load), 2);
});

test("a failed refresh keeps the older copy; a failed first load is not kept", async () => {
  const { server, jobs, clock } = setup();
  const a = server();
  const bad = async (): Promise<number> => { throw new Error("down"); };
  await assert.rejects(a("k", 100, bad));
  assert.equal(await a("k", 100, async () => 7), 7);
  clock.t += 500;
  assert.equal(await a("k", 100, bad), 7);
  await jobs[0]();
  assert.equal(await a("k", 100, bad), 7);
});

test("an unreachable or damaged store only costs speed", async () => {
  const { server, db } = setup();
  const down: Store = { get: async () => { throw new Error("x"); }, set: async () => { throw new Error("x"); }, lock: async () => { throw new Error("x"); } };
  assert.equal(await server(down)("k", 100, async () => 3), 3);
  db.set("k", "{not json");
  assert.equal(await server()("k", 100, async () => 4), 4);
});
