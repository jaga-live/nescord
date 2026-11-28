import { DiscordAPIError, type RestClient } from '@nescord/rest';
import type { CacheStore } from '../cache/store';

export interface FetchOptions {
  /** Skip the cache and fetch from Discord. The result is still cached. */
  force?: boolean;
  /** Read only the cache; never call Discord. Resolves `null` on a miss. */
  cacheOnly?: boolean;
}

/**
 * Base of every resource (`bot.guilds`, `bot.members`, ...). Reads are
 * cache-first, mutations write their result back, and gateway events keep
 * entries fresh. `remember`, `forget` and `clear` let you edit the cache
 * yourself.
 */
export abstract class Resource<T> {
  constructor(
    protected readonly rest: RestClient,
    /** This resource's store; `undefined` when its cache is off (`max: 0`). */
    readonly store: CacheStore | undefined,
  ) {}

  /** Removes every cached entry of this resource. */
  async clear(): Promise<void> {
    await this.store?.clear();
  }

  protected async cached(
    key: string,
    load: () => Promise<T>,
    options: FetchOptions = {},
  ): Promise<T | null> {
    if (this.store && !options.force) {
      const hit = await this.store.get<T>(key);

      if (hit !== undefined) {
        return hit;
      }
    }

    if (options.cacheOnly) {
      return null;
    }

    const value = await load().catch(nullOnNotFound);

    if (value !== null) {
      await this.store?.set(key, value);
    }

    return value;
  }

  protected async put<V extends T>(key: string, value: V): Promise<V> {
    await this.store?.set(key, value);

    return value;
  }

  protected async evict(key: string): Promise<void> {
    await this.store?.delete(key);
  }
}

function nullOnNotFound(err: unknown): null {
  if (err instanceof DiscordAPIError && err.status === 404) {
    return null;
  }

  throw err;
}
