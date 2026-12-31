import { after } from "next/server";
import { redis1 } from "@/lib/redis";
import { makeKeeper } from "@/lib/kept";

const KEEP_S = 60 * 24 * 3600; // an unused copy is dropped after 60 days

/** See src/lib/kept.ts. Change the key's version when the shape of what is kept changes. */
export const kept = makeKeeper(
  {
    get: async (key) => (await redis1("GET", `kept:${key}`)) as string | null,
    set: async (key, value) => void (await redis1("SET", `kept:${key}`, value, "EX", KEEP_S)),
    lock: async (key) => (await redis1("SET", `kept-lock:${key}`, "1", "NX", "EX", 120)) !== null,
  },
  // after() lets the work finish once the visitor has their answer.
  (work) => after(work)
);
