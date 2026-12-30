import type {
  RESTGetAPIGuildRolesResult,
  RESTPatchAPIGuildRoleResult,
  RESTPostAPIGuildRoleResult,
} from 'discord-api-types/v10';
import { BaseService, route } from './base.service';

export interface CreateRoleBody {
  name?: string;
  /** Bitfield as a string, e.g. `String(PermissionFlagsBits.SendMessages)`. */
  permissions?: string;
  /** RGB as a number, e.g. `0x5865f2`. */
  color?: number;
  /** Shown separately in the member list. */
  hoist?: boolean;
  icon?: string | null;
  unicode_emoji?: string | null;
  mentionable?: boolean;
  [key: string]: unknown;
}

export class RoleService extends BaseService {
  list(guildId: string) {
    return this.$get<RESTGetAPIGuildRolesResult>(
      route`/guilds/${guildId}/roles`,
    );
  }

  create(guildId: string, body: CreateRoleBody, reason?: string) {
    return this.$post<RESTPostAPIGuildRoleResult>(
      route`/guilds/${guildId}/roles`,
      body,
      { reason },
    );
  }

  edit(guildId: string, roleId: string, body: CreateRoleBody, reason?: string) {
    return this.$patch<RESTPatchAPIGuildRoleResult>(
      route`/guilds/${guildId}/roles/${roleId}`,
      body,
      { reason },
    );
  }

  delete(guildId: string, roleId: string, reason?: string) {
    return this.$delete<null>(route`/guilds/${guildId}/roles/${roleId}`, {
      reason,
    });
  }
}
