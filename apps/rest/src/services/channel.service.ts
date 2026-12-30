import type {
  RESTDeleteAPIChannelResult,
  RESTGetAPIChannelResult,
  RESTGetAPIGuildChannelsResult,
  RESTPatchAPIChannelResult,
  RESTPostAPIGuildChannelResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export interface CreateChannelBody {
  name: string;
  /** A `ChannelType`; defaults to a text channel. */
  type?: number;
  topic?: string;
  bitrate?: number;
  user_limit?: number;
  /** Slow mode in seconds. */
  rate_limit_per_user?: number;
  position?: number;
  /** Category id. */
  parent_id?: string;
  nsfw?: boolean;
  permission_overwrites?: unknown[];
  [key: string]: unknown;
}

export class ChannelService extends BaseService {
  /** Any channel, thread or DM the bot can see. */
  get(channelId: string) {
    return this.$get<RESTGetAPIChannelResult>(route`/channels/${channelId}`);
  }

  /** Every channel of a guild; threads are not included. */
  list(guildId: string) {
    return this.$get<RESTGetAPIGuildChannelsResult>(
      route`/guilds/${guildId}/channels`,
    );
  }

  create(guildId: string, body: CreateChannelBody, reason?: string) {
    return this.$post<RESTPostAPIGuildChannelResult>(
      route`/guilds/${guildId}/channels`,
      body,
      { reason },
    );
  }

  edit(channelId: string, body: Record<string, unknown>, reason?: string) {
    return this.$patch<RESTPatchAPIChannelResult>(
      route`/channels/${channelId}`,
      body,
      { reason },
    );
  }

  delete(channelId: string, reason?: string) {
    return this.$delete<RESTDeleteAPIChannelResult>(
      route`/channels/${channelId}`,
      {
        reason,
      },
    );
  }

  /** `type` 0 is a role, 1 a member; `allow` and `deny` are bitfield strings. */
  setPermission(
    channelId: string,
    overwriteId: string,
    body: { type: 0 | 1; allow: string; deny: string },
    reason?: string,
  ) {
    return this.$put<null>(
      route`/channels/${channelId}/permissions/${overwriteId}`,
      body,
      { reason },
    );
  }

  deletePermission(channelId: string, overwriteId: string, reason?: string) {
    return this.$delete<null>(
      route`/channels/${channelId}/permissions/${overwriteId}`,
      { reason },
    );
  }
}
