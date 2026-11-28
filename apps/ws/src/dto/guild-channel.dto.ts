export interface PermissionOverwriteDto {
  id: string;
  type: number;
  allow: string;
  deny: string;
}

export class GuildChannelDto {
  id: string;
  guildId: string;
  name: string;
  type: number;
  topic: string | null;
  parentId: string | null;
  position: number;
  lastMessageId: string | null;
  nsfw: boolean;
  rateLimitPerUser: number;
  userLimit: number;
  bitrate: number;
  permissionOverwrites: PermissionOverwriteDto[];
  rtcRegion: string | null;

  constructor(c: any) {
    this.id = c.id;
    this.guildId = c.guild_id ?? c.guildId ?? '';
    this.name = c.name;
    this.type = c.type;
    this.topic = c.topic ?? null;
    this.parentId = c.parent_id ?? null;
    this.position = c.position ?? 0;
    this.lastMessageId = c.last_message_id ?? null;
    this.nsfw = !!c.nsfw;
    this.rateLimitPerUser = c.rate_limit_per_user ?? 0;
    this.userLimit = c.user_limit ?? 0;
    this.bitrate = c.bitrate ?? 0;
    this.permissionOverwrites = (c.permission_overwrites ?? []).map(
      (o: any) => ({
        id: o.id,
        type: o.type,
        allow: String(o.allow ?? ''),
        deny: String(o.deny ?? ''),
      }),
    );
    this.rtcRegion = c.rtc_region ?? null;
  }
}
