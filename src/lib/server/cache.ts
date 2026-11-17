// Small in-memory TTL cache with request de-duplication.
//
// Why: the real-time subway key allows 1,000 calls a day. Several favourites refreshing
// every few seconds would burn through that, so identical requests within the TTL share
// one upstream call, and concurrent identical requests share one in-flight promise.
// On an upstream error, a recently expired value is served instead (stale-if-error).
// Memory is per server instance; the CDN `s-maxage` header adds a shared layer on top.

interface Entry<T> { value: T; expires: number; storedAt: number }

export interface TtlCache<T> {
  /** storedAt = when the value was fetched upstream, so callers can age time-relative data. */
  get(key: string, load: () => Promise<T>, opts?: { maxAgeMs?: number }): Promise<{ value: T; hit: boolean; stale: boolean; storedAt: number }>;
  clear(): void;
}

export function createTtlCache<T>({
  ttlMs,
  staleIfErrorMs = 0,
  max = 500,
  now = () => Date.now(),
}: { ttlMs: number; staleIfErrorMs?: number; max?: number; now?: () => number }): TtlCache<T> {
  const store = new Map<string, Entry<T>>();
  const inflight = new Map<string, Promise<T>>();

  return {
    async get(key, load, opts) {
      const hit = store.get(key);
      // maxAgeMs: the caller wants something at most this old (manual refresh), even inside the TTL
      const fresh = hit && hit.expires > now() && (opts?.maxAgeMs === undefined || now() - hit.storedAt <= opts.maxAgeMs);
      if (hit && fresh) return { value: hit.value, hit: true, stale: false, storedAt: hit.storedAt };

      let p = inflight.get(key);
      if (!p) {
        p = load().finally(() => inflight.delete(key));
        inflight.set(key, p);
      }
      try {
        const value = await p;
        if (store.size >= max) store.delete(store.keys().next().value as string); // drop oldest
        const storedAt = now();
        store.set(key, { value, expires: storedAt + ttlMs, storedAt });
        return { value, hit: false, stale: false, storedAt };
      } catch (err) {
        if (hit && hit.expires + staleIfErrorMs > now()) return { value: hit.value, hit: true, stale: true, storedAt: hit.storedAt };
        throw err;
      }
    },
    clear() { store.clear(); inflight.clear(); },
  };
}
