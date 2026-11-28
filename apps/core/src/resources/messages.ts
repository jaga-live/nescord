import type {
  ListMessagesQuery,
  RawFile,
  SendMessageBody,
} from '@nescord/rest';
import { GuildMessageDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

const key = (channelId: string, messageId: string) =>
  `${channelId}:${messageId}`;

/** Messages, keyed by channel and message. New messages are cached; edits and deletes evict. */
export class Messages extends Resource<GuildMessageDto> {
  /** Cache first, then Discord. Needs Read Message History in that channel. */
  get(channelId: string, messageId: string, options?: FetchOptions) {
    return this.cached(
      key(channelId, messageId),
      async () =>
        new GuildMessageDto(await this.rest.message.get(channelId, messageId)),
      options,
    );
  }

  /** Newest first, always from Discord; each one is cached. */
  async list(channelId: string, query?: ListMessagesQuery) {
    const raw = await this.rest.message.list(channelId, query);

    return Promise.all(raw.map((m) => this.remember(new GuildMessageDto(m))));
  }

  /** Sends text or a full body and caches the result. Mentions are blocked unless `allowed_mentions` is set. */
  async send(
    channelId: string,
    body: string | SendMessageBody,
    files?: RawFile[],
  ) {
    const raw = await this.rest.message.send(
      channelId,
      typeof body === 'string' ? { content: body } : body,
      files,
    );

    return this.remember(new GuildMessageDto(raw));
  }

  /** Sends a message that replies to `message`. */
  reply(
    message: Pick<GuildMessageDto, 'channelId' | 'id'>,
    body: string | SendMessageBody,
    files?: RawFile[],
  ) {
    const payload = typeof body === 'string' ? { content: body } : body;

    return this.send(
      message.channelId,
      {
        ...payload,
        message_reference: {
          message_id: message.id,
          fail_if_not_exists: false,
        },
      },
      files,
    );
  }

  /** Edits one of the bot's messages and caches the result. */
  async edit(
    channelId: string,
    messageId: string,
    body: string | SendMessageBody,
  ) {
    const raw = await this.rest.message.edit(
      channelId,
      messageId,
      typeof body === 'string' ? { content: body } : body,
    );

    return this.remember(new GuildMessageDto(raw));
  }

  async delete(channelId: string, messageId: string, reason?: string) {
    await this.rest.message.delete(channelId, messageId, reason);
    await this.forget(channelId, messageId);
  }

  /** `emoji` is a unicode emoji or `name:id` for a custom one. */
  react(channelId: string, messageId: string, emoji: string) {
    return this.rest.message.react(channelId, messageId, emoji);
  }

  /** Writes a message into the cache. */
  remember(message: GuildMessageDto) {
    return this.put(key(message.channelId, message.id), message);
  }

  /** Removes a message from the cache. */
  forget(channelId: string, messageId: string) {
    return this.evict(key(channelId, messageId));
  }
}
