// Checks the limits on "Read a contract" for guests, with a mocked Upstash (fake fetch). Run:
// node --import ./scripts/ts-paths.mjs scripts/test-contract-limits.mts
Object.assign(process.env, { NODE_ENV: "production", APP_PASSWORD: "test-password-not-real", UPSTASH_REDIS_REST_URL: "https://redis.invalid", UPSTASH_REDIS_REST_TOKEN: "fake", GUARD_BYPASS_TOKEN: "bypass-not-real" });
const { NextRequest } = await import("next/server");
const { admit, contractsLeft } = await import("../src/lib/guard");
console.error = console.log = () => undefined;
const say = (s: string) => process.stdout.write(s + "\n");

const db = new Map<string, string>();
let countersDown = false;
globalThis.fetch = (async (_u: string, init: { body: string }) => {
  const cmds = JSON.parse(init.body) as (string | number)[][];
  if (countersDown && cmds.some((c) => String(c[1]).includes("contracts:"))) throw new Error("network down");
  return new Response(JSON.stringify(cmds.map((c) => {
    const k = String(c[1]);
    if (c[0] === "GET") return { result: db.get(k) ?? null };
    if (c[0] === "INCRBY") { db.set(k, String(Number(db.get(k) ?? 0) + Number(c[2]))); return { result: Number(db.get(k)) }; }
    return { result: null };
  })));
}) as typeof fetch;

const id = (n: number) => String(n).padStart(12, "0"), day = new Date().toISOString().slice(0, 10);
const invite = (n: number, x: object = {}) => db.set(`invite:${id(n)}`, JSON.stringify({ id: id(n), name: `Guest ${n}`, expires: Date.now() / 1000 + 9999, dailyLimit: 1, revoked: false, contracts: true, ...x }));
const go = async (n: number, contract = true, headers = {}) => {
  const a = await admit(new NextRequest("https://app.example/api", { headers }), { session: { r: "guest", i: id(n), e: 9e9 }, question: "Contract read", contract });
  if (a.ok) await a.finish({ turns: 1, input: 10, output: 1, cache_read: 0, cache_write: 0 });
  return a.ok ? "ok" : `${a.status} ${a.code}`;
};
let fails = 0;
const check = (label: string, got: unknown, want: unknown) => { const ok = got === want; if (!ok) fails++; say(`${ok ? "ok  " : "FAIL"} ${label}: ${got}${ok ? "" : ` (want ${want})`}`); };

invite(1);
check("starts with two", await contractsLeft(id(1)), 2);
check("first", await go(1), "ok");
check("one left", await contractsLeft(id(1)), 1);
check("second", await go(1), "ok");
check("third refused", await go(1), "429 daily_limit");
check("questions untouched by contracts", await go(1, false), "ok");
check("question limit still holds", await go(1, false), "429 daily_limit");
invite(2, { contracts: undefined });
check("setting absent", await go(2), "403 no_contracts");
check("test bypass does not open it", await go(2, true, { "x-guard-bypass": "bypass-not-real" }), "403 no_contracts");
invite(3, { revoked: true });
check("switched-off invitation", await go(3), "403 invite_ended");
invite(4); countersDown = true;
check("counters unreachable: refused", await go(4), "503 limits_unavailable");
countersDown = false;
db.set(`contracts:${day}`, "9"); invite(5); invite(6);
check("one left for everyone", await contractsLeft(id(5)), 1);
check("tenth of the day", await go(5), "ok");
check("eleventh refused", await go(6), "429 capacity");
check("refusal does not use up the guest's own two", db.get(`v:inv_${id(6)}:contracts:${day}`), undefined);
say(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
