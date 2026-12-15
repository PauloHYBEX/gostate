interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export class QueryCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private hits = 0;
  private misses = 0;

  get<T>(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    this.hits += 1;
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs: number): T {
    this.store.set(key, { value, expiresAt: Date.now() + Math.max(100, ttlMs) });
    return value;
  }

  getOrSet<T>(key: string, ttlMs: number, compute: () => T): T {
    const cached = this.get<T>(key);
    if (cached !== undefined) return cached;
    const value = compute();
    return this.set(key, value, ttlMs);
  }

  invalidate(key: string): void {
    this.store.delete(key);
  }

  invalidatePrefix(prefix: string): void {
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) this.store.delete(k);
    }
  }

  clear(): void {
    this.store.clear();
  }

  stats() {
    const now = Date.now();
    for (const [k, entry] of this.store.entries()) {
      if (now > entry.expiresAt) this.store.delete(k);
    }
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      keys: this.store.size,
      hit_rate: total > 0 ? Math.round((this.hits / total) * 1000) / 10 : 0,
    };
  }
}

export const queryCache = new QueryCache();
