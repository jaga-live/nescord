import { GuildBanDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

const key = (guildId: string, userId: string) => `${guildId}:${userId}`;

/**
 * Bans, keyed by guild and user. Off by default; turn it on with
 * `cache.resources.ban`. Kept fresh by `guildBanAdd` and `guildBanRemove`.
 */
export class Bans extends Resource<GuildBanDto> {
  /** Cache first, then Discord. `null` when the user is not banned. */
  get(guildId: string, userId: string, options?: FetchOptions) {
    return this.cached(
      key(guildId, userId),
      async () =>
        new GuildBanDto({
          ...(await this.rest.ban.get(guildId, userId)),
          guild_id: guildId,
        }),
      options,
    );
  }

  /** Up to `limit` bans (default 1000) from Discord; each one is cached. */
  async list(
    guildId: string,
    query?: { limit?: number; before?: string; after?: string },
  ) {
    const raw = await this.rest.ban.list(guildId, query);

    return Promise.all(
      raw.map((b) =>
        this.remember(new GuildBanDto({ ...b, guild_id: guildId })),
      ),
    );
  }

  /** Bans a user. `deleteMessageSeconds` removes their recent messages, up to 7 days. */
  async add(
    guildId: string,
    userId: string,
    options?: { reason?: string; deleteMessageSeconds?: number },
  ) {
    await this.rest.ban.add(guildId, userId, options);
    await this.forget(guildId, userId);
  }

  /** Lifts a ban. */
  async remove(guildId: string, userId: string, reason?: string) {
    await this.rest.ban.remove(guildId, userId, reason);
    await this.forget(guildId, userId);
  }

  /** Writes a ban into the cache. */
  remember(ban: GuildBanDto) {
    return this.put(key(ban.guildId, ban.user.id), ban);
  }

  /** Removes a ban from the cache. */
  forget(guildId: string, userId: string) {
    return this.evict(key(guildId, userId));
  }

  /** Removes every cached ban of a guild. */
  async forgetGuild(guildId: string) {
    await this.store?.clear(`${guildId}:`);
  }
}
