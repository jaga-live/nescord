import type { GatewayTypingStartDispatchData } from 'discord-api-types/v10';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { camelize, type CamelCased } from './util';

export type TypingStartDto = Omit<
  CamelCased<GatewayTypingStartDispatchData>,
  'guildId' | 'member'
> & {
  guildId: string | null;
  member: GuildMemberDto | null;
};

export function toTypingStart(
  typing: GatewayTypingStartDispatchData,
): TypingStartDto {
  const { guild_id: guildId, member } = typing;

  return {
    ...camelize(typing),
    guildId: guildId ?? null,
    member: member && guildId ? toMember(member, guildId) : null,
  };
}
