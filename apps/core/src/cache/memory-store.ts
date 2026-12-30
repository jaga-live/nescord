import { parseDuration, type Duration } from './duration';
import type { CacheSetOptions, CacheStore, CounterState } from './store';

export interface MemoryStoreOptions {
  /** Maximum number of entries. The least recently used entry is evicted first. Default 10,000. */
  maxSize?: number;
  /** Default TTL for entries set without one. No expiry when omitted. */
  ttl?: Duration;
  /**
   * Store values as JSON and parse them on read, exactly like the Redis and
   * MongoDB stores: callers can't mutate cached data, and every store returns
   * the same shape (undefined fields dropped, Dates as strings). Default `true`.
   * Turn it off only for trusted, immutable data where the copy cost matters.
   */
  clone?: boolean;
  /** How often expired entries that were never read are swept. Default 60s; `0` disables the timer. */
  sweepInterval?: Duration;
  /** Clock override for tests. */
  now?: () => number;
}

interface Entry {
  /** The JSON text when `clone` is on, else the value itself. */
  value: unknown;
  /** Absolute expiry in ms since epoch, or 0 for none. */
  expiresAt: number;
}

const DEFAULT_MAX_SIZE = 10_000;
const DEFAULT_SWEEP_INTERVAL_MS = 60_000;

/** JSON text for a cache value; throws for values JSON cannot represent. */
export function toJson(key: string, value: unknown): string {
  const json = JSON.stringify(value);

  if (json === undefined) {
    throw new TypeError(`Cannot cache a ${typeof value} for key "${key}"`);
  }

  return json;
}

/** In-process LRU cache with TTL. The default store; needs no dependencies. */
export class MemoryStore implements CacheStore {
  readonly name = 'memory';
  readonly local = true;

  private readonly entries = new Map<string, Entry>();
  private readonly maxSize: number;
  private readonly defaultTtlMs: number;
  private readonly clone: boolean;
  private readonly now: () => number;
  private sweepTimer?: NodeJS.Timeout;

  constructor(options: MemoryStoreOptions = {}) {
    this.maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;

    if (!Number.isInteger(this.maxSize) || this.maxSize < 1) {
      throw new RangeError(
        `maxSize must be a positive integer, got ${this.maxSize}`,
      );
    }

    this.defaultTtlMs =
      options.ttl === undefined ? 0 : parseDuration(options.ttl);
    this.clone = options.clone ?? true;
    this.now = options.now ?? Date.now;

    const sweepMs =
      options.sweepInterval === undefined
        ? DEFAULT_SWEEP_INTERVAL_MS
        : parseDuration(options.sweepInterval);

    if (sweepMs > 0) {
      this.sweepTimer = setInterval(() => this.sweep(), sweepMs);
      this.sweepTimer.unref();
    }
  }

  /** Number of entries currently held, including expired ones not yet removed. */
  get size(): number {
    return this.entries.size;
  }

  async get<T = unknown>(key: string): Promise<T | undefined> {
    return this.read(key) as T | undefined;
  }

  async set<T = unknown>(
    key: string,
    value: T,
    options?: CacheSetOptions,
  ): Promise<void> {
    this.write(key, value, this.expiryFor(options));
  }

  async delete(key: string): Promise<boolean> {
    const entry = this.entries.get(key);

    if (!entry) {
      return false;
    }

    this.entries.delete(key);

    return !this.isExpired(entry);
  }

  async getMany<T = unknown>(keys: string[]): Promise<Map<string, T>> {
    const found = new Map<string, T>();

    for (const key of keys) {
      const value = this.read(key);

      if (value !== undefined) {
        found.set(key, value as T);
      }
    }

    return found;
  }

  async setMany<T = unknown>(
    entries: Array<readonly [key: string, value: T]>,
    options?: CacheSetOptions,
  ): Promise<void> {
    const expiresAt = this.expiryFor(options);

    for (const [key, value] of entries) {
      this.write(key, value, expiresAt);
    }
  }

  async deleteMany(keys: string[]): Promise<number> {
    let removed = 0;

    for (const key of keys) {
      if (await this.delete(key)) {
        removed++;
      }
    }

    return removed;
  }

  async clear(prefix?: string): Promise<void> {
    if (!prefix) {
      this.entries.clear();

      return;
    }

    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
  }

  async increment(key: string, ttl: Duration, by = 1): Promise<CounterState> {
    const current = this.read(key);

    if (current === undefined && by < 0) {
      return { count: 0, ttl: 0 };
    }

    const live = current === undefined ? undefined : this.entries.get(key);
    const count = (Number(current) || 0) + by;
    const ttlMs = parseDuration(ttl);
    const expiresAt = live?.expiresAt ?? (ttlMs > 0 ? this.now() + ttlMs : 0);

    this.write(key, count, expiresAt);

    return { count, ttl: expiresAt ? expiresAt - this.now() : 0 };
  }

  async close(): Promise<void> {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
    }

    this.sweepTimer = undefined;
    this.entries.clear();
  }

  /** Removes expired entries. Runs on a timer; call it directly in tests. */
  sweep(): number {
    let removed = 0;

    for (const [key, entry] of this.entries) {
      if (this.isExpired(entry)) {
        this.entries.delete(key);
        removed++;
      }
    }

    return removed;
  }

  private read(key: string): unknown {
    const entry = this.entries.get(key);

    if (!entry) {
      return undefined;
    }

    if (this.isExpired(entry)) {
      this.entries.delete(key);

      return undefined;
    }

    // Re-insert so Map order tracks recency; the first key is the least recently used.
    this.entries.delete(key);
    this.entries.set(key, entry);

    return this.clone ? JSON.parse(entry.value as string) : entry.value;
  }

  private write(key: string, value: unknown, expiresAt: number): void {
    if (value === undefined) {
      throw new TypeError(
        `Cannot cache undefined for key "${key}". Use null or delete the key.`,
      );
    }

    this.entries.delete(key);
    this.entries.set(key, {
      value: this.clone ? toJson(key, value) : value,
      expiresAt,
    });
    this.evict();
  }

  private evict(): void {
    // Oldest first, expired or not: scanning for expired entries here would
    // cost a pass over the whole store on every insert once it is full.
    for (const key of this.entries.keys()) {
      if (this.entries.size <= this.maxSize) {
        break;
      }

      this.entries.delete(key);
    }
  }

  private expiryFor(options?: CacheSetOptions): number {
    const ttlMs =
      options?.ttl === undefined
        ? this.defaultTtlMs
        : parseDuration(options.ttl);

    return ttlMs > 0 ? this.now() + ttlMs : 0;
  }

  private isExpired(entry: Entry): boolean {
    return entry.expiresAt !== 0 && entry.expiresAt <= this.now();
  }
}
