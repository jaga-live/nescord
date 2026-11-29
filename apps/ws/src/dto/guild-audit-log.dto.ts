import type {
  APIAuditLogChange,
  APIAuditLogEntry,
} from 'discord-api-types/v10';
import { camelize, type CamelCased } from './util';

/** One changed field: `key` is Discord's field name, with `oldValue` and `newValue`. */
export type AuditLogChangeDto = CamelCased<APIAuditLogChange>;

/** One audit log entry. Cached by `bot.auditLogs` when that cache is on. */
export type GuildAuditLogEntryDto = CamelCased<APIAuditLogEntry> & {
  guildId: string;
  /** When it happened, in ms since epoch (from the entry's snowflake id). */
  createdAt: number;
};

export function toAuditLogEntry(
  entry: APIAuditLogEntry,
  guildId: string,
): GuildAuditLogEntryDto {
  return {
    ...camelize(entry),
    guildId,
    createdAt: Number((BigInt(entry.id) >> 22n) + 1_420_070_400_000n),
  };
}
