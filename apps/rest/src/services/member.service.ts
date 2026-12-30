import type {
  RESTGetAPIGuildMemberResult,
  RESTGetAPIGuildMembersResult,
  RESTGetAPIGuildMembersSearchResult,
  RESTPatchAPIGuildMemberResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export interface UpdateMemberBody {
  /** `null` resets it. */
  nick?: string | null;
  /** Replaces every role the member has. */
  roles?: string[];
  mute?: boolean;
  deaf?: boolean;
  /** Moves the member to this voice channel, or disconnects them with `null`. */
  channel_id?: string | null;
  /** ISO timestamp; `null` clears a timeout. */
  communication_disabled_until?: string | null;
  flags?: number;
  [key: string]: unknown;
}

export class MemberService extends BaseService {
  get(guildId: string, userId: string) {
    return this.$get<RESTGetAPIGuildMemberResult>(
      route`/guilds/${guildId}/members/${userId}`,
    );
  }

  /** Needs the Server Members intent. `limit` 1-1000 (default 1); page with `after`. */
  list(guildId: string, query?: { limit?: number; after?: string }) {
    return this.$get<RESTGetAPIGuildMembersResult>(
      route`/guilds/${guildId}/members`,
      { query: { ...query } },
    );
  }

  /** Members whose username or nickname starts with `query`. */
  search(guildId: string, query: string, limit = 10) {
    return this.$get<RESTGetAPIGuildMembersSearchResult>(
      route`/guilds/${guildId}/members/search`,
      { query: { query, limit } },
    );
  }

  update(
    guildId: string,
    userId: string,
    body: UpdateMemberBody,
    reason?: string,
  ) {
    return this.$patch<RESTPatchAPIGuildMemberResult>(
      route`/guilds/${guildId}/members/${userId}`,
      body,
      { reason },
    );
  }

  kick(guildId: string, userId: string, reason?: string) {
    return this.$delete<null>(route`/guilds/${guildId}/members/${userId}`, {
      reason,
    });
  }

  /** `durationSeconds` of 0 clears the timeout; Discord allows up to 28 days. */
  timeout(
    guildId: string,
    userId: string,
    durationSeconds: number,
    reason?: string,
  ) {
    const until =
      durationSeconds > 0
        ? new Date(Date.now() + durationSeconds * 1000).toISOString()
        : null;

    return this.update(
      guildId,
      userId,
      { communication_disabled_until: until },
      reason,
    );
  }

  addRole(guildId: string, userId: string, roleId: string, reason?: string) {
    return this.$put<null>(
      route`/guilds/${guildId}/members/${userId}/roles/${roleId}`,
      undefined,
      { reason },
    );
  }

  removeRole(guildId: string, userId: string, roleId: string, reason?: string) {
    return this.$delete<null>(
      route`/guilds/${guildId}/members/${userId}/roles/${roleId}`,
      { reason },
    );
  }
}
