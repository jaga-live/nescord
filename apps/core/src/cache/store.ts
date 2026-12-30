import type { Duration } from './duration';

export interface CacheSetOptions {
  /**
   * Time to live. Overrides the store's default TTL.
   * `0` stores the entry without expiry, even when the store has a default TTL.
   * Leave undefined to use the store's default (no expiry when it has none).
   */
  ttl?: Duration;
}

export interface CounterState {
  count: number;
  /** ms until the counter expires; 0 when it never does. */
  ttl: number;
}

/**
 * The one interface every cache backend implements (memory, Redis, MongoDB, ...).
 *
 * Contract, checked by `runCacheStoreConformance` for every driver:
 * - Values must be JSON-serializable. `undefined` is rejected with a `TypeError`; `null` is a valid value.
 * - Reads return a copy: mutating a returned object never changes what is stored.
 * - A missing or expired key reads as `undefined`.
 * - `set` replaces the value and its TTL; setting without a TTL on a key that had one clears that TTL
 *   (the store default applies instead).
 * - Keys are opaque strings. Glob and regex characters in keys and prefixes have no special meaning.
 */
export interface CacheStore {
  /** Short driver name for logs and errors, e.g. `memory`, `redis`, `mongo`. */
  readonly name: string;

  /**
   * True when entries live inside this process (the memory store). The
   * worker role refuses such stores: each replica would keep its own copy.
   */
  readonly local?: boolean;

  get<T = unknown>(key: string): Promise<T | undefined>;

  set<T = unknown>(
    key: string,
    value: T,
    options?: CacheSetOptions,
  ): Promise<void>;

  /** Returns `true` when the key existed and was removed. */
  delete(key: string): Promise<boolean>;

  /** Returns only the keys that were found. Missing or expired keys are absent from the map. */
  getMany<T = unknown>(keys: string[]): Promise<Map<string, T>>;

  setMany<T = unknown>(
    entries: Array<readonly [key: string, value: T]>,
    options?: CacheSetOptions,
  ): Promise<void>;

  /** Returns how many of the given keys existed and were removed. */
  deleteMany(keys: string[]): Promise<number>;

  /**
   * Removes every key that starts with `prefix` (plain text match), or every key when omitted.
   * Use it to purge a namespace or a guild, e.g. `clear('member:123456:')`.
   */
  clear(prefix?: string): Promise<void>;

  /**
   * Optional. Adds `by` to the counter at `key` in one atomic step; a new counter
   * expires `ttl` after it was created. Returns the new count and the ms left
   * until it expires. `by` defaults to 1; a negative `by` on a missing or
   * expired counter changes nothing and returns `{ count: 0, ttl: 0 }`.
   * Command cooldowns use it, so replicas share one count;
   * without it they fall back to `get` + `set`, where two racing uses can both pass.
   */
  increment?(key: string, ttl: Duration, by?: number): Promise<CounterState>;

  /** Releases timers and connections the store opened. Safe to call more than once. */
  close(): Promise<void>;
}
