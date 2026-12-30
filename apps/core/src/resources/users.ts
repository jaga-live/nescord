import type { SendMessageBody } from '@nescord/rest';
import { toMessage, toUser, type UserDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

/** How long this process trusts its copy of the bot's own user. */
const SELF_TTL_MS = 60 * 60_000;

/** Users by id. Filled from members, message authors and interactions. */
export class Users extends Resource<UserDto> {
  private self?: { user: Promise<UserDto>; until: number };

  /** Cache first, then Discord. `null` for an unknown id. */
  get(userId: string, options?: FetchOptions) {
    return this.cached(
      userId,
      async () => toUser(await this.rest.user.get(userId)),
      options,
    );
  }

  /**
   * The bot's own user. Kept in this process (not the cache store) and asked
   * from Discord at most once an hour, since commands and checks read it
   * often; `userUpdate` refreshes it.
   */
  async me(options: FetchOptions = {}): Promise<UserDto | null> {
    const now = Date.now();

    if (options.force || !this.self || this.self.until <= now) {
      if (options.cacheOnly) {
        return this.self ? this.self.user : null;
      }

      const user = this.rest.user.getCurrent().then(toUser);

      this.self = { user, until: now + SELF_TTL_MS };
      // A failed call is not kept, so the next read tries again.
      user.catch(() => {
        if (this.self?.user === user) {
          this.self = undefined;
        }
      });
    }

    return this.self.user;
  }

  /** Replaces this process's copy of the bot's own user (from `userUpdate`). */
  rememberMe(user: UserDto) {
    this.self = {
      user: Promise.resolve(user),
      until: Date.now() + SELF_TTL_MS,
    };
  }

  /** Opens a DM channel and sends a message. Fails with code 50007 if the user blocks DMs from the bot. */
  async dm(userId: string, body: string | SendMessageBody) {
    const raw = await this.rest.user.sendDM(
      userId,
      typeof body === 'string' ? { content: body } : body,
    );

    return toMessage(raw);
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
