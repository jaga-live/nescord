import type { CacheSetOptions, CacheStore } from './store';

/**
 * Returns a view of `store` where every key is prefixed with `${namespace}:`.
 * Lets one backend serve several entities (`member`, `channel`, ...) without key clashes,
 * and `clear()` on the view only removes that namespace.
 * Closing the view does not close the underlying store.
 */
export function scopeStore(store: CacheStore, namespace: string): CacheStore {
  const prefix = `${namespace}:`;
  const scoped = (key: string) => prefix + key;

  return {
    name: `${store.name}:${namespace}`,
    local: store.local,

    get: (key) => store.get(scoped(key)),

    set: (key, value, options?: CacheSetOptions) =>
      store.set(scoped(key), value, options),

    delete: (key) => store.delete(scoped(key)),

    async getMany<T = unknown>(keys: string[]) {
      const found = await store.getMany<T>(keys.map(scoped));
      const result = new Map<string, T>();

      for (const [key, value] of found) {
        result.set(key.slice(prefix.length), value);
      }

      return result;
    },

    setMany: (entries, options) =>
      store.setMany(
        entries.map(([key, value]) => [scoped(key), value] as const),
        options,
      ),

    deleteMany: (keys) => store.deleteMany(keys.map(scoped)),

    clear: (subPrefix) => store.clear(prefix + (subPrefix ?? '')),

    ...(store.increment && {
      increment: (key, ttl, by) => store.increment!(scoped(key), ttl, by),
    }),

    close: async () => undefined,
  };
}
