import { parseDuration, type Duration } from './duration';
import { MemoryStore, type MemoryStoreOptions } from './memory-store';
import type { CacheStore } from './store';

export type ResourceName =
  | 'guild'
  | 'channel'
  | 'role'
  | 'member'
  | 'user'
  | 'message'
  | 'auditLog'
  | 'ban'
  | 'voiceState';

export const RESOURCE_NAMES: readonly ResourceName[] = [
  'guild',
  'channel',
  'role',
  'member',
  'user',
  'message',
  'auditLog',
  'ban',
  'voiceState',
];

/** Cached without any configuration. Every other resource is opt-in. */
export const DEFAULT_CACHED: readonly ResourceName[] = [
  'guild',
  'channel',
  'role',
  'member',
];

export interface ResourceLimits {
  /** ms; 0 means no expiry. */
  ttl: number;
  /** Max entries. Only the memory store enforces it; Redis and MongoDB rely on `ttl`. */
  max: number;
}

/** Builds the store for one resource from its limits. `memory()` is the built-in one. */
export type StoreFactory = (
  resource: ResourceName,
  limits: ResourceLimits,
) => CacheStore;

export interface ResourceCacheOptions {
  /** How long an entry lives, e.g. `'10m'`. `0` keeps entries until they are evicted. */
  ttl?: Duration;
  /** Max entries (memory store only). `0` turns caching off for this resource. */
  max?: number;
  /** Overrides `CacheOptions.store` for this resource. */
  store?: StoreFactory;
}

export interface CacheOptions {
  /** Where entries live: `memory()` (default), `redis({ client })` or `mongo({ db })`. */
  store?: StoreFactory;
  /**
   * Per-resource settings. guild, channel, role and member are cached by
   * default; `true` or an object turns another one on, `false` turns one off.
   * @example { user: true, auditLog: { ttl: '30s' }, member: { ttl: '5m' }, role: false }
   */
  resources?: Partial<Record<ResourceName, ResourceCacheOptions | boolean>>;
}

/** Limits a resource gets when it is on. Roles are one list per guild, so the role `max` counts guilds. */
export const DEFAULT_RESOURCE_LIMITS: Record<
  ResourceName,
  { ttl: Duration; max: number }
> = {
  guild: { ttl: '1h', max: 10_000 },
  channel: { ttl: '1h', max: 50_000 },
  role: { ttl: '1h', max: 10_000 },
  member: { ttl: '10m', max: 100_000 },
  user: { ttl: '1h', max: 100_000 },
  message: { ttl: '10m', max: 10_000 },
  auditLog: { ttl: '5m', max: 10_000 },
  ban: { ttl: '1h', max: 50_000 },
  voiceState: { ttl: '1h', max: 50_000 },
};

/** The in-memory store: an LRU with TTL per resource. */
export function memory(
  options: Omit<MemoryStoreOptions, 'maxSize' | 'ttl'> = {},
): StoreFactory {
  return (_resource, { ttl, max }) =>
    new MemoryStore({ ...options, ttl, maxSize: max });
}

export function createResourceStores(
  options: CacheOptions = {},
): Record<ResourceName, CacheStore | undefined> {
  const stores = {} as Record<ResourceName, CacheStore | undefined>;

  for (const name of RESOURCE_NAMES) {
    const setting = options.resources?.[name];
    const on =
      setting === undefined ? DEFAULT_CACHED.includes(name) : setting !== false;

    if (!on) {
      continue;
    }

    const config = {
      ...DEFAULT_RESOURCE_LIMITS[name],
      ...(typeof setting === 'object' ? setting : {}),
    };

    if (!Number.isInteger(config.max) || config.max < 0) {
      throw new RangeError(
        `cache.resources.${name}.max must be a non-negative integer, got ${config.max}`,
      );
    }

    if (config.max === 0) {
      continue;
    }

    const factory = config.store ?? options.store ?? memory();

    stores[name] = factory(name, {
      ttl: parseDuration(config.ttl),
      max: config.max,
    });
  }

  return stores;
}
