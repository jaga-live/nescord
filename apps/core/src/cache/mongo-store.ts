import { parseDuration, type Duration } from './duration';
import { toJson } from './memory-store';
import type { StoreFactory } from './resource-cache';
import type { CacheSetOptions, CacheStore, CounterState } from './store';

/** A `Db` from the `mongodb` package. You create, connect and close the client. */
export interface MongoDbLike {
  collection(name: string): unknown;
}

/** One cached entry. `v` is JSON text, so every store returns exactly the same data. */
interface CacheDoc {
  _id: string;
  v: string;
  /** Absent when the entry never expires. */
  exp?: Date;
}

/** The part of a `mongodb` Collection this store uses. */
interface Collection {
  findOne(filter: object, options: object): Promise<Pick<CacheDoc, 'v'> | null>;
  find(
    filter: object,
    options: object,
  ): { toArray(): Promise<Pick<CacheDoc, '_id' | 'v'>[]> };
  replaceOne(filter: object, doc: object, options: object): Promise<unknown>;
  bulkWrite(operations: object[], options: object): Promise<unknown>;
  deleteOne(filter: object): Promise<{ deletedCount: number }>;
  deleteMany(filter: object): Promise<{ deletedCount: number }>;
  createIndex(spec: object, options: object): Promise<string>;
  findOneAndUpdate(
    filter: object,
    update: object[],
    options: object,
  ): Promise<unknown>;
}

/** A counter written by `increment`; `v` mirrors `c` so `get` reads it too. */
interface CounterDoc {
  c: number;
  exp?: Date;
}

export interface MongoStoreOptions {
  db: MongoDbLike;
  /** Collection for this store, e.g. `nescord_member`. */
  collection: string;
  /** Default TTL for entries set without one. No expiry when omitted. */
  ttl?: Duration;
  /** Clock override for tests. */
  now?: () => number;
}

export interface MongoCacheOptions {
  db: MongoDbLike;
  /** Each resource gets its own collection: `<prefix><resource>`. Default `nescord_`. */
  collectionPrefix?: string;
}

const TTL_INDEX = 'nescord_exp_ttl';

/**
 * One document per entry, `{ _id: key, v: json, exp?: Date }`, in one
 * collection per resource. The `_id` index serves reads and the anchored
 * prefix match of `clear(prefix)`; a TTL index on `exp` (created on first
 * use) removes expired documents. MongoDB runs that cleanup about once a
 * minute, so reads also skip entries whose `exp` has passed.
 *
 * `max` is not enforced: entries leave by TTL.
 */
export class MongoStore implements CacheStore {
  readonly name = 'mongo';

  private readonly collection: Collection;
  private readonly defaultTtlMs: number;
  private readonly now: () => number;
  private indexed?: Promise<string>;

  constructor(options: MongoStoreOptions) {
    this.collection = options.db.collection(options.collection) as Collection;
    this.defaultTtlMs =
      options.ttl === undefined ? 0 : parseDuration(options.ttl);
    this.now = options.now ?? Date.now;
  }

  async get<T = unknown>(key: string): Promise<T | undefined> {
    const doc = await this.collection.findOne(this.live({ _id: key }), {
      projection: { v: 1 },
    });

    return doc ? JSON.parse(doc.v) : undefined;
  }

  async set<T = unknown>(
    key: string,
    value: T,
    options?: CacheSetOptions,
  ): Promise<void> {
    const doc = this.doc(key, value, options);

    await this.ensureIndex();
    await this.collection.replaceOne({ _id: key }, doc, { upsert: true });
  }

  async delete(key: string): Promise<boolean> {
    const { deletedCount } = await this.collection.deleteOne(
      this.live({ _id: key }),
    );

    return deletedCount > 0;
  }

  async getMany<T = unknown>(keys: string[]): Promise<Map<string, T>> {
    const found = new Map<string, T>();

    if (!keys.length) {
      return found;
    }

    const docs = await this.collection
      .find(this.live({ _id: { $in: [...new Set(keys)] } }), {
        projection: { v: 1 },
      })
      .toArray();

    for (const doc of docs) {
      found.set(doc._id, JSON.parse(doc.v));
    }

    return found;
  }

  async setMany<T = unknown>(
    entries: Array<readonly [key: string, value: T]>,
    options?: CacheSetOptions,
  ): Promise<void> {
    // The bulk is unordered, so repeated keys are collapsed to the last value first.
    const operations = [...new Map(entries)].map(([key, value]) => ({
      replaceOne: {
        filter: { _id: key },
        replacement: this.doc(key, value, options),
        upsert: true,
      },
    }));

    if (!operations.length) {
      return;
    }

    await this.ensureIndex();
    await this.collection.bulkWrite(operations, { ordered: false });
  }

  async deleteMany(keys: string[]): Promise<number> {
    if (!keys.length) {
      return 0;
    }

    const { deletedCount } = await this.collection.deleteMany(
      this.live({ _id: { $in: [...new Set(keys)] } }),
    );

    return deletedCount;
  }

  async clear(prefix = ''): Promise<void> {
    await this.collection.deleteMany(
      prefix ? { _id: { $regex: `^${escapeRegex(prefix)}` } } : {},
    );
  }

  async increment(key: string, ttl: Duration, by = 1): Promise<CounterState> {
    const ttlMs = parseDuration(ttl);

    await this.ensureIndex();

    // Stamped after the index, so building it does not shorten the window.
    const now = new Date(this.now());
    const mirror = { $set: { v: { $toString: '$c' } } };
    const live =
      ttlMs > 0
        ? { $gt: ['$exp', now] }
        : { $eq: [{ $type: '$exp' }, 'missing'] };
    const counted = { $and: [live, { $isNumber: '$c' }] };
    const options = { returnDocument: 'after', projection: { c: 1, exp: 1 } };
    // Taking back never creates a counter: only a live one changes.
    const result = (await (by < 0
      ? this.collection.findOneAndUpdate(
          this.live({ _id: key, c: { $type: 'number' } }),
          [{ $set: { c: { $add: ['$c', by] } } }, mirror],
          options,
        )
      : this.collection.findOneAndUpdate(
          { _id: key },
          [
            {
              $set: {
                c: { $cond: [counted, { $add: ['$c', by] }, by] },
                exp:
                  ttlMs > 0
                    ? { $cond: [live, '$exp', new Date(now.getTime() + ttlMs)] }
                    : '$$REMOVE',
              },
            },
            mirror,
          ],
          { ...options, upsert: true },
        ))) as CounterDoc | { value: CounterDoc | null } | null;
    // Driver 6 returns the document, older drivers wrap it in `value`.
    const doc = result && 'value' in result ? result.value : result;

    if (!doc) {
      return { count: 0, ttl: 0 };
    }

    // Measured from the reply: a concurrent call with a later clock may have set `exp`.
    return {
      count: doc.c,
      ttl: doc.exp ? Math.max(0, doc.exp.getTime() - this.now()) : 0,
    };
  }

  /** The client belongs to you, so this does not disconnect it. */
  async close(): Promise<void> {}

  private doc(key: string, value: unknown, options?: CacheSetOptions) {
    const ttlMs =
      options?.ttl === undefined
        ? this.defaultTtlMs
        : parseDuration(options.ttl);
    const v = toJson(key, value);

    return ttlMs > 0 ? { v, exp: new Date(this.now() + ttlMs) } : { v };
  }

  /** Adds "not expired yet" to a filter; documents without `exp` never expire. */
  private live(filter: object): object {
    return {
      ...filter,
      $or: [
        { exp: { $exists: false } },
        { exp: { $gt: new Date(this.now()) } },
      ],
    };
  }

  private ensureIndex(): Promise<string> {
    this.indexed ??= this.collection
      .createIndex({ exp: 1 }, { name: TTL_INDEX, expireAfterSeconds: 0 })
      .catch((err: unknown) => {
        this.indexed = undefined;
        throw err;
      });

    return this.indexed;
  }
}

/**
 * Stores every cached resource in MongoDB, one collection per resource, so
 * all workers share one cache.
 * @example cache: { store: mongo({ db: (await new MongoClient(url).connect()).db('bot') }) }
 */
export function mongo(options: MongoCacheOptions): StoreFactory {
  const prefix = options.collectionPrefix ?? 'nescord_';

  return (resource, { ttl }) =>
    new MongoStore({ db: options.db, collection: prefix + resource, ttl });
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
