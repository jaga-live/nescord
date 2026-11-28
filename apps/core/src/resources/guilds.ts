import { GuildDto } from '@nescord/ws';
import type { RESTGetCurrentApplicationResult } from 'discord-api-types/v10';
import { Resource, type FetchOptions } from './resource';

/** Guilds by id. Kept fresh by `guildCreate`, `guildUpdate` and `guildDelete`. */
export class Guilds extends Resource<GuildDto> {
  /** Cache first, then Discord. `null` when the bot is not in the guild. */
  get(guildId: string, options?: FetchOptions) {
    return this.cached(
      guildId,
      async () => new GuildDto(await this.rest.guild.get(guildId)),
      options,
    );
  }

  /**
   * How many guilds the bot is in, across every shard and worker. Discord's
   * approximate count (refreshed by Discord, not live); one REST call, not cached.
   */
  async count(): Promise<number> {
    const app = await this.rest.request<RESTGetCurrentApplicationResult>(
      'GET',
      '/applications/@me',
    );

    return app.approximate_guild_count ?? 0;
  }

  /** Edits the guild (Discord's snake_case fields, e.g. `{ name }`) and caches the result. */
  async edit(guildId: string, body: Record<string, unknown>, reason?: string) {
    return this.remember(
      new GuildDto(await this.rest.guild.edit(guildId, body, reason)),
    );
  }

  /** The bot leaves the guild. */
  async leave(guildId: string) {
    await this.rest.guild.leave(guildId);
    await this.forget(guildId);
  }

  /** Writes a guild into the cache. */
  remember(guild: GuildDto) {
    return this.put(guild.id, guild);
  }

  /** Removes a guild from the cache; the next `get` asks Discord. */
  forget(guildId: string) {
    return this.evict(guildId);
  }
}
