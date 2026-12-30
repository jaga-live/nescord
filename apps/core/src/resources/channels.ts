import type { CreateChannelBody } from '@nescord/rest';
import { toChannel, type GuildChannelDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

/** Channels by id. Seeded by `guildCreate`, kept fresh by channel events. */
export class Channels extends Resource<GuildChannelDto> {
  /** Cache first, then Discord. `null` when it does not exist or the bot can't see it. */
  get(channelId: string, options?: FetchOptions) {
    return this.cached(
      channelId,
      async () => toChannel(await this.rest.channel.get(channelId)),
      options,
    );
  }

  /** Every channel of a guild, always from Discord; each one is cached. */
  async list(guildId: string) {
    const raw = await this.rest.channel.list(guildId);

    return Promise.all(raw.map((c) => this.remember(toChannel(c, guildId))));
  }

  async create(guildId: string, body: CreateChannelBody, reason?: string) {
    return this.remember(
      toChannel(await this.rest.channel.create(guildId, body, reason), guildId),
    );
  }

  /** Edits the channel (Discord's snake_case fields, e.g. `{ topic }`) and caches the result. */
  async edit(
    channelId: string,
    body: Record<string, unknown>,
    reason?: string,
  ) {
    return this.remember(
      toChannel(await this.rest.channel.edit(channelId, body, reason)),
    );
  }

  async delete(channelId: string, reason?: string) {
    await this.rest.channel.delete(channelId, reason);
    await this.forget(channelId);
  }

  /** Writes a channel into the cache. */
  remember(channel: GuildChannelDto) {
    return this.put(channel.id, channel);
  }

  /** Removes a channel from the cache. */
  forget(channelId: string) {
    return this.evict(channelId);
  }
}
