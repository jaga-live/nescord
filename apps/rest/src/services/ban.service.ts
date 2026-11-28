import type {
  RESTGetAPIGuildBanResult,
  RESTGetAPIGuildBansResult,
} from 'discord-api-types/v10';
import { BaseService } from './base.service';

export class BanService extends BaseService {
  list(
    guildId: string,
    query?: { limit?: number; before?: string; after?: string },
  ) {
    return this.$get<RESTGetAPIGuildBansResult>(`/guilds/${guildId}/bans`, {
      query: { ...query },
    });
  }

  get(guildId: string, userId: string) {
    return this.$get<RESTGetAPIGuildBanResult>(
      `/guilds/${guildId}/bans/${userId}`,
    );
  }

  /** `deleteMessageSeconds` removes their recent messages, up to 604800 (7 days). */
  add(
    guildId: string,
    userId: string,
    options: { reason?: string; deleteMessageSeconds?: number } = {},
  ) {
    const body =
      options.deleteMessageSeconds !== undefined
        ? { delete_message_seconds: options.deleteMessageSeconds }
        : undefined;

    return this.$put<null>(`/guilds/${guildId}/bans/${userId}`, body, {
      reason: options.reason,
    });
  }

  remove(guildId: string, userId: string, reason?: string) {
    return this.$delete<null>(`/guilds/${guildId}/bans/${userId}`, {
      reason,
    });
  }
}
