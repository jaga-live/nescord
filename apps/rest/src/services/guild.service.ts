import type {
  RESTGetAPIAuditLogResult,
  RESTGetAPIGuildInvitesResult,
  RESTGetAPIGuildResult,
  RESTGetAPIGuildVanityUrlResult,
  RESTGetAPIGuildVoiceStateUserResult,
  RESTPatchAPIGuildResult,
  RESTPutAPIGuildIncidentActionsResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export interface AuditLogQuery {
  user_id?: string;
  /** An `AuditLogEvent` number. */
  action_type?: number;
  before?: string;
  after?: string;
  /** 1-100, default 50. */
  limit?: number;
}

export class GuildService extends BaseService {
  /** `withCounts` adds approximate member and presence counts. */
  get(guildId: string, withCounts = true) {
    return this.$get<RESTGetAPIGuildResult>(route`/guilds/${guildId}`, {
      query: { with_counts: withCounts },
    });
  }

  edit(guildId: string, body: Record<string, unknown>, reason?: string) {
    return this.$patch<RESTPatchAPIGuildResult>(
      route`/guilds/${guildId}`,
      body,
      {
        reason,
      },
    );
  }

  /** The bot leaves the guild. */
  leave(guildId: string) {
    return this.$delete<null>(route`/users/@me/guilds/${guildId}`);
  }

  getAuditLogs(guildId: string, query?: AuditLogQuery) {
    return this.$get<RESTGetAPIAuditLogResult>(
      route`/guilds/${guildId}/audit-logs`,
      { query: { ...query } },
    );
  }

  getInvites(guildId: string) {
    return this.$get<RESTGetAPIGuildInvitesResult>(
      route`/guilds/${guildId}/invites`,
    );
  }

  getVanityUrl(guildId: string) {
    return this.$get<RESTGetAPIGuildVanityUrlResult>(
      route`/guilds/${guildId}/vanity-url`,
    );
  }

  /** A member's voice state; 404 when they are not in a voice channel. */
  getVoiceState(guildId: string, userId: string) {
    return this.$get<RESTGetAPIGuildVoiceStateUserResult>(
      route`/guilds/${guildId}/voice-states/${userId}`,
    );
  }

  /** Pauses invites or DMs until an ISO timestamp; `null` re-enables that action now. */
  setIncidentActions(
    guildId: string,
    options: {
      invitesDisabledUntil?: string | null;
      dmsDisabledUntil?: string | null;
    },
  ) {
    return this.$put<RESTPutAPIGuildIncidentActionsResult>(
      route`/guilds/${guildId}/incident-actions`,
      {
        invites_disabled_until: options.invitesDisabledUntil ?? null,
        dms_disabled_until: options.dmsDisabledUntil ?? null,
      },
    );
  }
}
