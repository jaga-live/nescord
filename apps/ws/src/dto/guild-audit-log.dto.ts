export interface AuditLogChangeDto {
  key: string;
  oldValue?: unknown;
  newValue?: unknown;
}

/** One audit log entry. Cached by `bot.auditLogs` when that cache is on. */
export class GuildAuditLogEntryDto {
  guildId: string;
  id: string;
  /** When it happened, in ms since epoch (from the entry's snowflake id). */
  createdAt: number;
  /** An `AuditLogEvent` number, e.g. 20 member kick, 22 member ban add, 12 channel delete. */
  actionType: number;
  targetId: string | null;
  /** Who did it. */
  userId: string | null;
  reason: string | null;
  changes: AuditLogChangeDto[];
  options: Record<string, unknown> | null;

  constructor(e: any) {
    this.guildId = e.guild_id ?? '';
    this.id = e.id;
    this.createdAt = Number((BigInt(e.id) >> 22n) + 1_420_070_400_000n);
    this.actionType = e.action_type;
    this.targetId = e.target_id ?? null;
    this.userId = e.user_id ?? null;
    this.reason = e.reason ?? null;
    this.changes = (e.changes ?? []).map((c: any) => ({
      key: c.key,
      oldValue: c.old_value,
      newValue: c.new_value,
    }));
    this.options = e.options ?? null;
  }
}
