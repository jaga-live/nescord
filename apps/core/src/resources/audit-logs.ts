import type { AuditLogQuery } from '@nescord/rest';
import { GuildAuditLogEntryDto } from '@nescord/ws';
import { Resource } from './resource';

const key = (guildId: string, entryId: string) => `${guildId}:${entryId}`;

/**
 * Audit log entries, keyed by guild and entry. Off by default; turn it on with
 * `cache.resources.auditLog` (a short `ttl` suits anti-nuke checks). Filled
 * from `guildAuditLogEntryCreate` (needs View Audit Log) and from `list()`.
 */
export class AuditLogs extends Resource<GuildAuditLogEntryDto> {
  /** A cached entry, or `null`. Discord has no endpoint for one entry, so this never calls it. */
  async get(guildId: string, entryId: string) {
    return (
      (await this.store?.get<GuildAuditLogEntryDto>(key(guildId, entryId))) ??
      null
    );
  }

  /** Recent entries from Discord, newest first; each one is cached. */
  async list(guildId: string, query?: AuditLogQuery) {
    const log = await this.rest.guild.getAuditLogs(guildId, query);

    return Promise.all(
      log.audit_log_entries.map((e) =>
        this.remember(new GuildAuditLogEntryDto({ ...e, guild_id: guildId })),
      ),
    );
  }

  /** Writes an entry into the cache. */
  remember(entry: GuildAuditLogEntryDto) {
    return this.put(key(entry.guildId, entry.id), entry);
  }

  /** Removes an entry from the cache. */
  forget(guildId: string, entryId: string) {
    return this.evict(key(guildId, entryId));
  }

  /** Removes every cached entry of a guild. */
  async forgetGuild(guildId: string) {
    await this.store?.clear(`${guildId}:`);
  }
}
