export class GuildRoleDto {
  id: string;
  guildId: string;
  name: string;
  color: number;
  hoist: boolean;
  position: number;
  permissions: string;
  managed: boolean;
  mentionable: boolean;
  icon: string | null;
  unicodeEmoji: string | null;
  flags: number;

  constructor(r: any) {
    this.id = r.id;
    this.guildId = r.guild_id ?? r.guildId ?? '';
    this.name = r.name;
    this.color = r.color ?? 0;
    this.hoist = !!r.hoist;
    this.position = r.position ?? 0;
    this.permissions = String(r.permissions ?? '0');
    this.managed = !!r.managed;
    this.mentionable = !!r.mentionable;
    this.icon = r.icon ?? null;
    this.unicodeEmoji = r.unicode_emoji ?? null;
    this.flags = r.flags ?? 0;
  }
}

export interface GuildRoleDeleteDto {
  guildId: string;
  roleId: string;
}
