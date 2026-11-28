import type { CreateRoleBody } from '@nescord/rest';
import { GuildRoleDto } from '@nescord/ws';
import { Resource, type FetchOptions } from './resource';

/**
 * Roles, cached as one list per guild since role checks usually need all of
 * them. Seeded by `guildCreate`; role events evict the list so the next read
 * reloads it.
 */
export class Roles extends Resource<GuildRoleDto[]> {
  /** Every role of a guild. Cache first, then Discord. */
  list(guildId: string, options?: FetchOptions) {
    return this.cached(
      guildId,
      async () => {
        const raw = await this.rest.role.list(guildId);

        return raw.map((r) => new GuildRoleDto({ ...r, guild_id: guildId }));
      },
      options,
    );
  }

  /** One role, read from the guild's list. */
  async get(guildId: string, roleId: string, options?: FetchOptions) {
    const roles = await this.list(guildId, options);

    return roles?.find((role) => role.id === roleId) ?? null;
  }

  async create(guildId: string, body: CreateRoleBody, reason?: string) {
    const raw = await this.rest.role.create(guildId, body, reason);

    await this.forget(guildId);

    return new GuildRoleDto({ ...raw, guild_id: guildId });
  }

  async edit(
    guildId: string,
    roleId: string,
    body: CreateRoleBody,
    reason?: string,
  ) {
    const raw = await this.rest.role.edit(guildId, roleId, body, reason);

    await this.forget(guildId);

    return new GuildRoleDto({ ...raw, guild_id: guildId });
  }

  async delete(guildId: string, roleId: string, reason?: string) {
    await this.rest.role.delete(guildId, roleId, reason);
    await this.forget(guildId);
  }

  /** Replaces a guild's cached role list. Pass every role, not just one. */
  remember(guildId: string, roles: GuildRoleDto[]) {
    return this.put(guildId, roles);
  }

  /** Removes a guild's role list from the cache. */
  forget(guildId: string) {
    return this.evict(guildId);
  }
}
