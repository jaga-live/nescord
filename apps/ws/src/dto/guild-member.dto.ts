import type { APIGuildMember, APIUser } from 'discord-api-types/v10';
import { camelize, type CamelCased } from './util';

export type UserDto = CamelCased<APIUser>;

type Member = CamelCased<APIGuildMember>;

/** A guild member. `deaf` and `mute` are missing from some events. */
export type GuildMemberDto = Omit<Member, 'user' | 'deaf' | 'mute'> &
  Partial<Pick<Member, 'deaf' | 'mute'>> & {
    guildId: string;
    user: UserDto;
    /** Same as `user.id`. */
    id: string;
    /** Interactions only: the member's permissions in that channel, as a bitfield string. */
    permissions?: string;
  };

/** What Discord sends for a member: some payloads leave out `user`, `deaf` or `mute`. */
export type RawMember = Omit<APIGuildMember, 'user' | 'deaf' | 'mute'> &
  Partial<Pick<APIGuildMember, 'user' | 'deaf' | 'mute'>> & {
    permissions?: string;
  };

export interface GuildMemberRemoveDto {
  guildId: string;
  user: UserDto;
}

export function toUser(user: APIUser): UserDto {
  return camelize(user);
}

/** `user` is needed when the payload has none, e.g. a message's author. */
export function toMember(
  member: RawMember,
  guildId: string,
  user: APIUser | undefined = member.user,
): GuildMemberDto {
  const mapped = camelize(user ?? ({} as APIUser));

  return {
    ...(camelize(member) as Omit<GuildMemberDto, 'guildId' | 'user' | 'id'>),
    guildId,
    user: mapped,
    id: mapped.id,
  };
}
