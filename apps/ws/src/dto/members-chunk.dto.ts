import type { GatewayGuildMembersChunkDispatchData } from 'discord-api-types/v10';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { toPresence, type PresenceUpdateDto } from './presence.dto';
import { camelize, type CamelCased } from './util';

export type GuildMembersChunkDto = Omit<
  CamelCased<GatewayGuildMembersChunkDispatchData>,
  'members' | 'presences'
> & {
  members: GuildMemberDto[];
  /** Only when presences were requested. */
  presences?: PresenceUpdateDto[];
};

export function toMembersChunk(
  chunk: GatewayGuildMembersChunkDispatchData,
): GuildMembersChunkDto {
  const { guild_id: guildId, presences } = chunk;

  return {
    ...(camelize(chunk) as unknown as GuildMembersChunkDto),
    members: (chunk.members ?? []).map((m) => toMember(m, guildId)),
    ...(presences && {
      presences: presences.map((p) => toPresence(p, guildId)),
    }),
  };
}
