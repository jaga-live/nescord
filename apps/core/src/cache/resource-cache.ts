import { parseDuration, type Duration } from './duration';
import { MemoryStore, type MemoryStoreOptions } from './memory-store';
import type { CacheStore } from './store';

export type ResourceName =
  'guild' | 'channel' | 'role' | 'member' | 'user' | 'message';

export const RESOURCE_NAMES: readonly ResourceName[] = [
  'guild',
  'channel',
  'role',
  'member',
  'user',
  'message',
];

export interface ResourceLimits {
  /** ms; 0 means no expiry. */
  ttl: number;
  max: number;
}

/** Builds the store for one resource from its limits. `memory()` is the built-in one. */
export type StoreFactory = (
  resource: ResourceName,
  limits: ResourceLimits,
) => CacheStore;

export interface ResourceCacheOptions {
  /** `0` keeps entries until they are evicted. */
  ttl?: Duration;
  /** Max entries for this resource. `0` turns caching off for it. */
  max?: number;
  /** Overrides `CacheOptions.store` for this resource. */
  store?: StoreFactory;
}

export interface CacheOptions {
  /** Defaults to `memory()`. */
  store?: StoreFactory;
  resources?: Partial<Record<ResourceName, ResourceCacheOptions>>;
}

/** Roles are cached as one list per guild, so the role `max` counts guilds. */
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
};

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
    const config = {
      ...DEFAULT_RESOURCE_LIMITS[name],
      ...options.resources?.[name],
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
