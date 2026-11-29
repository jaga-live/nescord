import type {
  APIGuild,
  GatewayGuildCreateDispatchData,
  GatewayGuildDeleteDispatchData,
} from 'discord-api-types/v10';
import type { EmojiDto, StickerDto } from './emoji.dto';
import { toChannel, type GuildChannelDto } from './guild-channel.dto';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { toRole, type GuildRoleDto } from './guild-role.dto';
import { toPresence, type PresenceUpdateDto } from './presence.dto';
import type { GuildScheduledEventDto } from './scheduled-event.dto';
import { toThread, type ThreadDto } from './thread.dto';
import { camelize, type CamelCased } from './util';
import { toVoiceState, type VoiceStateDto } from './voice.dto';

type GatewayGuild = CamelCased<GatewayGuildCreateDispatchData>;

/**
 * A server, as cached by `bot.guilds`. Its roles are in `bot.roles` and its
 * channels in `bot.channels`.
 */
export type GuildDto = Omit<
  CamelCased<APIGuild>,
  'roles' | 'emojis' | 'stickers'
> & {
  /** When the bot joined. Only `guildCreate` sends it; the cache keeps it. */
  joinedAt?: string;
  /** Member total at the time of `guildCreate`; the cache keeps it. */
  memberCount?: number;
  unavailable?: boolean;
};

/** `guildUpdate` payload: the guild with its full role, emoji and sticker lists. */
export type GuildUpdateDto = GuildDto & {
  roles: GuildRoleDto[];
  emojis: EmojiDto[];
  stickers: StickerDto[];
};

/**
 * `guildCreate` payload: the guild plus what Discord sends with it. nescord
 * seeds the channel, role, member and voice state caches from it, then caches
 * the guild without these lists. During an outage Discord may send only `id`
 * and `unavailable`, with empty lists.
 */
export type GuildCreateDto = GuildUpdateDto & {
  joinedAt: string;
  memberCount: number;
  /** More members than the gateway's large threshold. */
  large: boolean;
  channels: GuildChannelDto[];
  /** Active threads the bot can see. */
  threads: ThreadDto[];
  /** Every member in small guilds; online and voice members in large ones. */
  members: GuildMemberDto[];
  /** Members in voice channels right now. */
  voiceStates: VoiceStateDto[];
  /** Needs the GuildPresences intent. */
  presences: PresenceUpdateDto[];
  stageInstances: GatewayGuild['stageInstances'];
  guildScheduledEvents: GuildScheduledEventDto[];
  soundboardSounds: GatewayGuild['soundboardSounds'];
};

/** `unavailable` is true during a Discord outage; absent means the bot left or was removed. */
export type GuildDeleteDto = CamelCased<GatewayGuildDeleteDispatchData>;

export function toGuildUpdate(guild: APIGuild): GuildUpdateDto {
  const mapped = camelize(guild) as unknown as GuildUpdateDto;

  return {
    ...mapped,
    roles: (guild.roles ?? []).map((r) => toRole(r, guild.id)),
    emojis: mapped.emojis ?? [],
    stickers: mapped.stickers ?? [],
  };
}

export function toGuildCreate(
  guild: GatewayGuildCreateDispatchData,
): GuildCreateDto {
  const { id } = guild;
  const mapped = camelize(guild) as unknown as GuildCreateDto;

  return {
    ...mapped,
    ...toGuildUpdate(guild),
    channels: (guild.channels ?? []).map((c) => toChannel(c, id)),
    threads: (guild.threads ?? []).map((t) => toThread(t, id)),
    members: (guild.members ?? []).map((m) => toMember(m, id)),
    voiceStates: (guild.voice_states ?? []).map((v) => toVoiceState(v, id)),
    presences: (guild.presences ?? []).map((p) => toPresence(p, id)),
    stageInstances: mapped.stageInstances ?? [],
    guildScheduledEvents: mapped.guildScheduledEvents ?? [],
    soundboardSounds: mapped.soundboardSounds ?? [],
  };
}
