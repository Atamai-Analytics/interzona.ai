// Slow figures that many pages need (for example counts across the whole samples table, 10-25 seconds) are worked out once and kept: in this
// server's memory, and in a store shared by all servers. A visitor gets the kept copy at once; when it is older than `freshMs` it is still
// served, and one server works out a new one in the background. Only the very first request, with nothing kept, waits.
// No imports, so it can be tested on its own; src/lib/kept-server.ts connects it to Redis.

export type Store = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  /** True for one caller at a time, so that several servers do not all redo the same work. */
  lock(key: string): Promise<boolean>;
};
type Entry = { at: number; value: unknown };

export function makeKeeper(store: Store, later: (work: () => Promise<void>) => void, now: () => number = Date.now) {
  const memory = new Map<string, Entry>();
  const loading = new Map<string, Promise<unknown>>();

  const read = async (key: string): Promise<Entry | null> => {
    try {
      const raw = await store.get(key);
      const e = raw ? (JSON.parse(raw) as Entry) : null;
      return e && typeof e.at === "number" && e.value !== undefined ? e : null;
    } catch {
      return null; // an unreachable store only costs speed
    }
  };

  const work = <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const running = loading.get(key);
    if (running) return running as Promise<T>;
    const p = (async () => {
      const value = await load();
      const e: Entry = { at: now(), value };
      memory.set(key, e);
      await store.set(key, JSON.stringify(e)).catch(() => undefined);
      return value;
    })().finally(() => loading.delete(key));
    loading.set(key, p);
    return p;
  };

  return async function kept<T>(key: string, freshMs: number, load: () => Promise<T>): Promise<T> {
    const isFresh = (e: Entry) => now() - e.at < freshMs;
    const own = memory.get(key);
    if (own && isFresh(own)) return own.value as T;
    const shared = await read(key);
    const best = shared && (!own || shared.at >= own.at) ? shared : own ?? null;
    if (!best) return work(key, load);
    memory.set(key, best);
    if (!isFresh(best) && !loading.has(key)) {
      later(async () => {
        try {
          if (await store.lock(key)) await work(key, load);
        } catch (e) {
          console.error(`[kept] refresh of ${key} failed:`, String(e).slice(0, 160)); // the older copy stays in use
        }
      });
    }
    return best.value as T;
  };
}
