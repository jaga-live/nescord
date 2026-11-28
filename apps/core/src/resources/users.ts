import type { SendMessageBody } from '@nescord/rest';
import { GuildMessageDto, UserDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

/** Users by id. Filled from members, message authors and interactions. */
export class Users extends Resource<UserDto> {
  /** Cache first, then Discord. `null` for an unknown id. */
  get(userId: string, options?: FetchOptions) {
    return this.cached(
      userId,
      async () => new UserDto(await this.rest.user.get(userId)),
      options,
    );
  }

  /** The bot's own user. */
  me(options?: FetchOptions) {
    return this.cached(
      '@me',
      async () => new UserDto(await this.rest.user.getCurrent()),
      options,
    );
  }

  /** Opens a DM channel and sends a message. Fails with code 50007 if the user blocks DMs from the bot. */
  async dm(userId: string, body: string | SendMessageBody) {
    const raw = await this.rest.user.sendDM(
      userId,
      typeof body === 'string' ? { content: body } : body,
    );

    return new GuildMessageDto(raw);
  }

  /** Writes a user into the cache. */
  remember(user: UserDto) {
    return this.put(user.id, user);
  }

  /** Removes a user from the cache. */
  forget(userId: string) {
    return this.evict(userId);
  }
}
