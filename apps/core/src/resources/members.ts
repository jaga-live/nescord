import type { UpdateMemberBody } from '@nescord/rest';
import { GuildMemberDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

const key = (guildId: string, userId: string) => `${guildId}:${userId}`;

/** Guild members, keyed by guild and user. Kept fresh by member, message and interaction events. */
export class Members extends Resource<GuildMemberDto> {
  /** Cache first, then Discord. `null` when the user is not in the guild. */
  get(guildId: string, userId: string, options?: FetchOptions) {
    return this.cached(
      key(guildId, userId),
      () => this.load(guildId, this.rest.member.get(guildId, userId)),
      options,
    );
  }

  /** Up to `limit` members (default 1, max 1000), always from Discord; each one is cached. Needs the Server Members intent. */
  async list(guildId: string, query?: { limit?: number; after?: string }) {
    const raw = await this.rest.member.list(guildId, query);

    return Promise.all(
      raw.map((m) =>
        this.remember(new GuildMemberDto({ ...m, guild_id: guildId })),
      ),
    );
  }

  /** Members whose username or nickname starts with `query`, from Discord; each one is cached. */
  async search(guildId: string, query: string, limit?: number) {
    const raw = await this.rest.member.search(guildId, query, limit);

    return Promise.all(
      raw.map((m) =>
        this.remember(new GuildMemberDto({ ...m, guild_id: guildId })),
      ),
    );
  }

  /** Edits nick, roles, voice state or timeout and caches the result. */
  async edit(
    guildId: string,
    userId: string,
    body: UpdateMemberBody,
    reason?: string,
  ) {
    return this.remember(
      await this.load(
        guildId,
        this.rest.member.update(guildId, userId, body, reason),
      ),
    );
  }

  /** `durationSeconds` of 0 clears the timeout. */
  async timeout(
    guildId: string,
    userId: string,
    durationSeconds: number,
    reason?: string,
  ) {
    return this.remember(
      await this.load(
        guildId,
        this.rest.member.timeout(guildId, userId, durationSeconds, reason),
      ),
    );
  }

  /** Evicts the member, so the next read sees the new roles. */
  async addRole(
    guildId: string,
    userId: string,
    roleId: string,
    reason?: string,
  ) {
    await this.rest.member.addRole(guildId, userId, roleId, reason);
    await this.forget(guildId, userId);
  }

  async removeRole(
    guildId: string,
    userId: string,
    roleId: string,
    reason?: string,
  ) {
    await this.rest.member.removeRole(guildId, userId, roleId, reason);
    await this.forget(guildId, userId);
  }

  async kick(guildId: string, userId: string, reason?: string) {
    await this.rest.member.kick(guildId, userId, reason);
    await this.forget(guildId, userId);
  }

  /** `deleteMessageSeconds` removes their recent messages, up to 7 days. */
  async ban(
    guildId: string,
    userId: string,
    options?: { reason?: string; deleteMessageSeconds?: number },
  ) {
    await this.rest.ban.add(guildId, userId, options);
    await this.forget(guildId, userId);
  }

  async unban(guildId: string, userId: string, reason?: string) {
    await this.rest.ban.remove(guildId, userId, reason);
  }

  /** Writes a member into the cache. */
  remember(member: GuildMemberDto) {
    return this.put(key(member.guildId, member.id), member);
  }

  /** Removes a member from the cache. */
  forget(guildId: string, userId: string) {
    return this.evict(key(guildId, userId));
  }

  /** Removes every cached member of a guild. */
  async forgetGuild(guildId: string) {
    await this.store?.clear(`${guildId}:`);
  }

  private async load(guildId: string, request: Promise<object>) {
    return new GuildMemberDto({ ...(await request), guild_id: guildId });
  }
}
