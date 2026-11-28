export class UserDto {
  id: string;
  username: string;
  globalName: string | null;
  discriminator: string;
  avatar: string | null;
  banner: string | null;
  bot: boolean;
  system: boolean;

  constructor(u: any) {
    this.id = u.id;
    this.username = u.username;
    this.globalName = u.global_name ?? u.globalName ?? null;
    this.discriminator = u.discriminator ?? '0';
    this.avatar = u.avatar ?? null;
    this.banner = u.banner ?? null;
    this.bot = !!u.bot;
    this.system = !!u.system;
  }
}

export class GuildMemberDto {
  guildId: string;
  user: UserDto;
  /** Convenience alias for `user.id`. */
  id: string;
  nick: string | null;
  /** Guild-specific avatar override. */
  avatar: string | null;
  roles: string[];
  joinedAt: string | null;
  premiumSince: string | null;
  pending: boolean;
  flags: number;
  permissions?: string;
  communicationDisabledUntil: string | null;

  constructor(m: any) {
    const userPayload = m.user ?? {};

    this.user = new UserDto(userPayload);
    this.id = userPayload.id ?? m.id;
    this.guildId = m.guild_id ?? m.guildId ?? '';
    this.nick = m.nick ?? null;
    this.avatar = m.avatar ?? null;
    this.roles = m.roles ?? [];
    this.joinedAt = m.joined_at ?? null;
    this.premiumSince = m.premium_since ?? null;
    this.pending = !!m.pending;
    this.flags = m.flags ?? 0;
    this.permissions = m.permissions;
    this.communicationDisabledUntil = m.communication_disabled_until ?? null;
  }
}

export interface GuildMemberRemoveDto {
  guildId: string;
  user: UserDto;
}
