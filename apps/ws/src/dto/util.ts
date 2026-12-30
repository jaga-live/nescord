/**
 * Keys Discord sends for its own clients. No `discord-api-types` definition has
 * them and they mean nothing to a bot, so events don't carry them. The `raw`
 * event still does.
 */
const INTERNAL_KEYS: ReadonlySet<string> = new Set([
  '_trace',
  'activity_instances',
  'application_command_counts',
  'channel_settings',
  'clan', // replaced by `primary_guild`
  'content_classification',
  'embedded_activities',
  'experiments',
  'guild_space_settings',
  'hd_streaming_buyer_id',
  'hd_streaming_until',
  'home_header',
  'inventory_settings',
  'lazy',
  'official_game_id',
  'processed_at_timestamp',
]);

type CamelKey<K> = K extends `${infer Head}_${infer Tail}`
  ? `${Head}${Capitalize<CamelKey<Tail> & string>}`
  : K;

/** A `discord-api-types` shape with camelCase keys, as events and resources return it. */
export type CamelCased<T> = T extends readonly unknown[]
  ? { [I in keyof T]: CamelCased<T[I]> }
  : T extends object
    ? { [K in keyof T as CamelKey<K>]: CamelCased<T[K]> }
    : T;

type KeysOf<T> = T extends unknown ? keyof T : never;
type ValueOf<T, K> = T extends unknown
  ? K extends keyof T
    ? T[K]
    : never
  : never;

/**
 * A union of object types as one object: keys every member has stay as they
 * are, the others become optional. Saves narrowing on `type` to read a field.
 */
export type Flat<T> = Pick<T, keyof T> & {
  [K in Exclude<KeysOf<T>, keyof T>]?: ValueOf<T, K>;
};

/** Copies a Discord payload with camelCase keys. Every field is kept except Discord's internal ones. */
export function camelize<T>(value: T): CamelCased<T> {
  return convert(value) as CamelCased<T>;
}

function convert(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(convert);
  }

  if (value === null || typeof value !== 'object') {
    return value;
  }

  const out: Record<string, unknown> = {};

  for (const [key, v] of Object.entries(value)) {
    if (!INTERNAL_KEYS.has(key)) {
      out[key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase())] =
        convert(v);
    }
  }

  return out;
}
