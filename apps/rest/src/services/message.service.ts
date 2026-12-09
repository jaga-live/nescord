import type { RawFile } from '@discordjs/rest';
import type {
  RESTGetAPIChannelMessageResult,
  RESTGetAPIChannelMessagesResult,
  RESTPatchAPIChannelMessageResult,
  RESTPostAPIChannelMessageCrosspostResult,
  RESTPostAPIChannelMessageResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

/** Message body in Discord's snake_case shape. See https://discord.com/developers/docs/resources/message#create-message */
export interface SendMessageBody {
  content?: string;
  embeds?: unknown[];
  components?: unknown[];
  /** Who may be pinged. nescord sends `{ parse: [] }` (nobody) when this is left out. */
  allowed_mentions?: unknown;
  message_reference?: unknown;
  tts?: boolean;
  /** `64` makes an interaction reply ephemeral; `4` suppresses embeds. */
  flags?: number;
  sticker_ids?: string[];
  [key: string]: unknown;
}

export interface ListMessagesQuery {
  around?: string;
  before?: string;
  after?: string;
  /** 1-100, default 50. */
  limit?: number;
}

export class MessageService extends BaseService {
  /** Mentions are blocked unless the body sets `allowed_mentions` itself. */
  send(channelId: string, body: SendMessageBody, files?: RawFile[]) {
    return this.$post<RESTPostAPIChannelMessageResult>(
      route`/channels/${channelId}/messages`,
      { allowed_mentions: { parse: [] }, ...body },
      { files },
    );
  }

  get(channelId: string, messageId: string) {
    return this.$get<RESTGetAPIChannelMessageResult>(
      route`/channels/${channelId}/messages/${messageId}`,
    );
  }

  /** Newest first. */
  list(channelId: string, query?: ListMessagesQuery) {
    return this.$get<RESTGetAPIChannelMessagesResult>(
      route`/channels/${channelId}/messages`,
      { query: { ...query } },
    );
  }

  edit(channelId: string, messageId: string, body: SendMessageBody) {
    return this.$patch<RESTPatchAPIChannelMessageResult>(
      route`/channels/${channelId}/messages/${messageId}`,
      body,
    );
  }

  delete(channelId: string, messageId: string, reason?: string) {
    return this.$delete<null>(
      route`/channels/${channelId}/messages/${messageId}`,
      {
        reason,
      },
    );
  }

  /** 2-100 messages, none older than two weeks. */
  bulkDelete(channelId: string, messageIds: string[], reason?: string) {
    return this.$post<null>(
      route`/channels/${channelId}/messages/bulk-delete`,
      { messages: messageIds },
      { reason },
    );
  }

  /** `emoji` is a unicode emoji or `name:id` for a custom one. */
  react(channelId: string, messageId: string, emoji: string) {
    return this.$put<null>(
      route`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
    );
  }

  unreact(channelId: string, messageId: string, emoji: string) {
    return this.$delete<null>(
      route`/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`,
    );
  }

  pin(channelId: string, messageId: string, reason?: string) {
    return this.$put<null>(
      route`/channels/${channelId}/pins/${messageId}`,
      undefined,
      { reason },
    );
  }

  unpin(channelId: string, messageId: string, reason?: string) {
    return this.$delete<null>(route`/channels/${channelId}/pins/${messageId}`, {
      reason,
    });
  }

  /** Publishes a message in an announcement channel to its followers. */
  crosspost(channelId: string, messageId: string) {
    return this.$post<RESTPostAPIChannelMessageCrosspostResult>(
      route`/channels/${channelId}/messages/${messageId}/crosspost`,
    );
  }
}
