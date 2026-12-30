import { camelize, type GuildDto } from '@nescord/ws';
import type {
  APIGuild,
  RESTGetCurrentApplicationResult,
} from 'discord-api-types/v10';
import { Resource, type FetchOptions } from './resource';

/** Lists a guild payload can carry that other resources hold, or that would go stale here. */
const LISTS = [
  'roles',
  'emojis',
  'stickers',
  'channels',
  'threads',
  'members',
  'voiceStates',
  'presences',
  'stageInstances',
  'guildScheduledEvents',
  'soundboardSounds',
  'large',
] as const;

/** Guilds by id. Kept fresh by `guildCreate`, `guildUpdate` and `guildDelete`. */
export class Guilds extends Resource<GuildDto> {
  /** Cache first, then Discord. `null` when the bot is not in the guild. */
  get(guildId: string, options?: FetchOptions) {
    return this.cached(
      guildId,
      async () => this.toCached(await this.rest.guild.get(guildId)),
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
    return this.put(
      guildId,
      await this.toCached(await this.rest.guild.edit(guildId, body, reason)),
    );
  }

  /** The bot leaves the guild. */
  async leave(guildId: string) {
    await this.rest.guild.leave(guildId);
    await this.forget(guildId);
  }

  /**
   * Writes a guild into the cache, without its role, channel or member lists.
   * `joinedAt` and `memberCount` are kept from the cached entry when `guild`
   * has none, since only `guildCreate` sends them.
   */
  async remember(guild: GuildDto) {
    return this.put(guild.id, await this.merge(guild));
  }

  /** Removes a guild from the cache; the next `get` asks Discord. */
  forget(guildId: string) {
    return this.evict(guildId);
  }

  private toCached(guild: APIGuild) {
    return this.merge(camelize(guild) as unknown as GuildDto);
  }

  private async merge(guild: GuildDto): Promise<GuildDto> {
    const next: Record<string, unknown> = { ...guild };

    for (const list of LISTS) {
      delete next[list];
    }

    const missing = (['joinedAt', 'memberCount'] as const).filter(
      (key) => guild[key] === undefined,
    );

    if (missing.length) {
      const old = await this.store?.get<GuildDto>(guild.id);

      for (const key of missing) {
        if (old?.[key] !== undefined) {
          next[key] = old[key];
        }
      }
    }

    return next as unknown as GuildDto;
  }
}
