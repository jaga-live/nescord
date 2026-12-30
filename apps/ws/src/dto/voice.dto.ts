import type {
  APIVoiceState,
  GatewayVoiceServerUpdateDispatchData,
} from 'discord-api-types/v10';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { camelize, type CamelCased } from './util';

/** A member's voice connection. Cached by `bot.voiceStates` when that cache is on. */
export type VoiceStateDto = Omit<
  CamelCased<APIVoiceState>,
  'guildId' | 'member'
> & {
  guildId: string;
  member: GuildMemberDto | null;
};

export type VoiceServerUpdateDto =
  CamelCased<GatewayVoiceServerUpdateDispatchData>;

export function toVoiceState(
  state: APIVoiceState,
  guildId = state.guild_id ?? '',
): VoiceStateDto {
  return {
    ...camelize(state),
    guildId,
    member: state.member ? toMember(state.member, guildId) : null,
  };
}
