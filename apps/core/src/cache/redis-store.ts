import { parseDuration, type Duration } from './duration';
import { toJson } from './memory-store';
import type { StoreFactory } from './resource-cache';
import type { CacheSetOptions, CacheStore } from './store';

/**
 * A connected client from `redis` (node-redis) or `ioredis`. nescord only
 * sends commands through it; you create, connect and close it.
 */
export type RedisClientLike = object;

export interface RedisStoreOptions {
  client: RedisClientLike;
  /** Prepended to every key, e.g. `nescord:member:`. */
  namespace: string;
  /** Default TTL for entries set without one. No expiry when omitted. */
  ttl?: Duration;
}

export interface RedisCacheOptions {
  client: RedisClientLike;
  /**
   * Key prefix; each resource adds its name, e.g. `nescord:member:<guild>:<user>`.
   * Give each bot its own prefix when several share one Redis. Default `nescord:`.
   */
  prefix?: string;
}

type Send = (args: string[]) => Promise<unknown>;

const SCAN_COUNT = '1000';
const UNLINK_BATCH = 500;

/**
 * One Redis string per entry holding the JSON value, with a native TTL
 * (`SET key value PX ttl`). Plain keys spread evenly across a cluster and avoid
 * huge per-guild hashes. Batch calls are pipelined, not `MGET`, so they also
 * work when keys live in different cluster slots.
 *
 * `max` is not enforced: entries leave by TTL. Set `maxmemory-policy
 * volatile-lru` so Redis evicts cache keys first if memory runs out.
 * `clear()` uses `SCAN` on the connected node, so it does not cover a
 * Redis Cluster yet.
 */
export class RedisStore implements CacheStore {
  readonly name = 'redis';

  private readonly send: Send;
  private readonly namespace: string;
  private readonly defaultTtlMs: number;

  constructor(options: RedisStoreOptions) {
    this.send = commandSender(options.client);
    this.namespace = options.namespace;
    this.defaultTtlMs =
      options.ttl === undefined ? 0 : parseDuration(options.ttl);
  }

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const json = await this.send(['GET', this.namespace + key]);

    return typeof json === 'string' ? JSON.parse(json) : undefined;
  }

  async set<T = unknown>(
    key: string,
    value: T,
    options?: CacheSetOptions,
  ): Promise<void> {
    await this.send(this.setCommand(key, value, this.ttlFor(options)));
  }

  async delete(key: string): Promise<boolean> {
    return Number(await this.send(['UNLINK', this.namespace + key])) > 0;
  }

  async getMany<T = unknown>(keys: string[]): Promise<Map<string, T>> {
    const unique = [...new Set(keys)];
    const values = await Promise.all(unique.map((key) => this.get<T>(key)));
    const found = new Map<string, T>();

    unique.forEach((key, i) => {
      if (values[i] !== undefined) {
        found.set(key, values[i]);
      }
    });

    return found;
  }

  async setMany<T = unknown>(
    entries: Array<readonly [key: string, value: T]>,
    options?: CacheSetOptions,
  ): Promise<void> {
    const ttlMs = this.ttlFor(options);
    // Serialise everything first, so a bad value writes nothing.
    const commands = [...new Map(entries)].map(([key, value]) =>
      this.setCommand(key, value, ttlMs),
    );

    await Promise.all(commands.map((command) => this.send(command)));
  }

  async deleteMany(keys: string[]): Promise<number> {
    const removed = await Promise.all(
      [...new Set(keys)].map((key) => this.delete(key)),
    );

    return removed.filter(Boolean).length;
  }

  async clear(prefix = ''): Promise<void> {
    const pattern = escapeGlob(this.namespace + prefix) + '*';
    let cursor = '0';

    do {
      const [next, keys] = (await this.send([
        'SCAN',
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        SCAN_COUNT,
      ])) as [string, string[]];

      for (let i = 0; i < keys.length; i += UNLINK_BATCH) {
        await this.send(['UNLINK', ...keys.slice(i, i + UNLINK_BATCH)]);
      }

      cursor = String(next);
    } while (cursor !== '0');
  }

  /** The client belongs to you, so this does not disconnect it. */
  async close(): Promise<void> {}

  private setCommand(key: string, value: unknown, ttlMs: number): string[] {
    const command = ['SET', this.namespace + key, toJson(key, value)];

    return ttlMs > 0 ? [...command, 'PX', String(ttlMs)] : command;
  }

  private ttlFor(options?: CacheSetOptions): number {
    return options?.ttl === undefined
      ? this.defaultTtlMs
      : parseDuration(options.ttl);
  }
}

/**
 * Stores every cached resource in Redis, so all workers share one cache.
 * @example cache: { store: redis({ client: await createClient({ url }).connect() }) }
 */
export function redis(options: RedisCacheOptions): StoreFactory {
  const prefix = options.prefix ?? 'nescord:';

  return (resource, { ttl }) =>
    new RedisStore({
      client: options.client,
      namespace: `${prefix}${resource}:`,
      ttl,
    });
}

function commandSender(client: RedisClientLike): Send {
  const c = client as {
    call?: (command: string, ...args: string[]) => Promise<unknown>;
    sendCommand?: (args: string[]) => Promise<unknown>;
  };

  // ioredis has both; its sendCommand takes a Command object, so check call first.
  if (typeof c.call === 'function') {
    return (args) => c.call!(args[0], ...args.slice(1));
  }

  if (typeof c.sendCommand === 'function') {
    return (args) => c.sendCommand!(args);
  }

  throw new TypeError(
    'redis({ client }) needs a client from the "redis" or "ioredis" package',
  );
}

function escapeGlob(text: string): string {
  return text.replace(/[*?[\]\\]/g, '\\$&');
}
