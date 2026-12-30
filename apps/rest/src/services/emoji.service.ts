import type {
  RESTGetAPIGuildEmojiResult,
  RESTGetAPIGuildEmojisResult,
  RESTPatchAPIGuildEmojiResult,
  RESTPostAPIGuildEmojiResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export class EmojiService extends BaseService {
  list(guildId: string) {
    return this.$get<RESTGetAPIGuildEmojisResult>(
      route`/guilds/${guildId}/emojis`,
    );
  }

  get(guildId: string, emojiId: string) {
    return this.$get<RESTGetAPIGuildEmojiResult>(
      route`/guilds/${guildId}/emojis/${emojiId}`,
    );
  }

  /** `image` is a `data:image/png;base64,...` string; `roles` limits who can use it. */
  create(
    guildId: string,
    body: { name: string; image: string; roles?: string[] },
    reason?: string,
  ) {
    return this.$post<RESTPostAPIGuildEmojiResult>(
      route`/guilds/${guildId}/emojis`,
      body,
      { reason },
    );
  }

  edit(
    guildId: string,
    emojiId: string,
    body: { name?: string; roles?: string[] | null },
    reason?: string,
  ) {
    return this.$patch<RESTPatchAPIGuildEmojiResult>(
      route`/guilds/${guildId}/emojis/${emojiId}`,
      body,
      { reason },
    );
  }

  delete(guildId: string, emojiId: string, reason?: string) {
    return this.$delete<null>(route`/guilds/${guildId}/emojis/${emojiId}`, {
      reason,
    });
  }
}
