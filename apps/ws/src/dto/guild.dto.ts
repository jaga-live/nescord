import { GuildChannelDto } from './guild-channel.dto';
import { GuildMemberDto } from './guild-member.dto';
import { GuildRoleDto } from './guild-role.dto';
import { ThreadDto } from './thread.dto';
import { VoiceStateDto } from './voice.dto';

/** A server. Cached by `bot.guilds`. */
export class GuildDto {
  id: string;
  name: string;
  description: string | null;
  icon: string | null;
  banner: string | null;
  features: string[];
  joinedAt: string | null;
  ownerId: string;
  preferredLocale: string;
  memberCount: number | null;
  maxMembers: number | null;
  verificationLevel: number;
  premiumTier: number;
  premiumSubscriptionCount: number;
  mfaLevel: number;
  afkChannelId: string | null;
  afkTimeout: number;
  systemChannelId: string | null;
  systemChannelFlags: number;
  rulesChannelId: string | null;
  publicUpdatesChannelId: string | null;
  defaultMessageNotifications: number;
  explicitContentFilter: number;
  unavailable?: boolean;

  constructor(g: any) {
    this.id = g.id;
    this.name = g.name;
    this.description = g.description ?? null;
    this.icon = g.icon ?? null;
    this.banner = g.banner ?? null;
    this.features = g.features ?? [];
    this.joinedAt = g.joined_at ?? null;
    this.ownerId = g.owner_id;
    this.preferredLocale = g.preferred_locale;
    this.memberCount = g.member_count ?? null;
    this.maxMembers = g.max_members ?? null;
    this.verificationLevel = g.verification_level;
    this.premiumTier = g.premium_tier;
    this.premiumSubscriptionCount = g.premium_subscription_count ?? 0;
    this.mfaLevel = g.mfa_level;
    this.afkChannelId = g.afk_channel_id ?? null;
    this.afkTimeout = g.afk_timeout ?? 0;
    this.systemChannelId = g.system_channel_id ?? null;
    this.systemChannelFlags = g.system_channel_flags ?? 0;
    this.rulesChannelId = g.rules_channel_id ?? null;
    this.publicUpdatesChannelId = g.public_updates_channel_id ?? null;
    this.defaultMessageNotifications = g.default_message_notifications;
    this.explicitContentFilter = g.explicit_content_filter;
    this.unavailable = g.unavailable;
  }
}

/**
 * `guildCreate` payload: the guild plus what Discord sends with it. nescord
 * seeds the channel, role and member caches from it, then caches the guild
 * without these lists.
 */
export class GuildCreateDto extends GuildDto {
  roles: GuildRoleDto[];
  channels: GuildChannelDto[];
  /** Active threads the bot can see. */
  threads: ThreadDto[];
  /** Every member in small guilds; online and voice members in large ones. */
  members: GuildMemberDto[];
  /** Members in voice channels right now. */
  voiceStates: VoiceStateDto[];
  /** More members than the gateway's large threshold. */
  large: boolean;

  constructor(g: any) {
    super(g);

    const withGuild = (x: any) => ({ ...x, guild_id: g.id });

    this.roles = (g.roles ?? []).map(
      (r: any) => new GuildRoleDto(withGuild(r)),
    );
    this.channels = (g.channels ?? []).map(
      (c: any) => new GuildChannelDto(withGuild(c)),
    );
    this.threads = (g.threads ?? []).map(
      (t: any) => new ThreadDto(withGuild(t)),
    );
    this.members = (g.members ?? []).map(
      (m: any) => new GuildMemberDto(withGuild(m)),
    );
    this.voiceStates = (g.voice_states ?? []).map(
      (v: any) => new VoiceStateDto(withGuild(v)),
    );
    this.large = !!g.large;
  }
}

/** `unavailable` is true during a Discord outage; absent means the bot left or was removed. */
export interface GuildDeleteDto {
  id: string;
  unavailable: boolean;
}
