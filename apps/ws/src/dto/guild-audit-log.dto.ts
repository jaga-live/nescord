export interface AuditLogChangeDto {
  key: string;
  oldValue?: unknown;
  newValue?: unknown;
}

export class GuildAuditLogEntryDto {
  guildId: string;
  id: string;
  actionType: number;
  targetId: string | null;
  userId: string | null;
  reason: string | null;
  changes: AuditLogChangeDto[];
  options: Record<string, unknown> | null;

  constructor(e: any) {
    this.guildId = e.guild_id ?? '';
    this.id = e.id;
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
