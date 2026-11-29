import type {
  GatewayMessageReactionAddDispatchData,
  GatewayMessageReactionRemoveAllDispatchData,
  GatewayMessageReactionRemoveEmojiDispatchData,
} from 'discord-api-types/v10';
import type { EmojiDto } from './emoji.dto';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { camelize, type CamelCased } from './util';

export type ReactionEmojiDto = EmojiDto;

/** `member` and `messageAuthorId` come with `messageReactionAdd` only. */
export type MessageReactionDto = Omit<
  CamelCased<GatewayMessageReactionAddDispatchData>,
  'guildId' | 'member'
> & {
  guildId: string | null;
  member: GuildMemberDto | null;
};

export type MessageReactionRemoveAllDto = Omit<
  CamelCased<GatewayMessageReactionRemoveAllDispatchData>,
  'guildId'
> & { guildId: string | null };

export type MessageReactionRemoveEmojiDto = Omit<
  CamelCased<GatewayMessageReactionRemoveEmojiDispatchData>,
  'guildId'
> & { guildId: string | null };

export function toReaction(
  reaction: GatewayMessageReactionAddDispatchData,
): MessageReactionDto {
  const { guild_id: guildId, member } = reaction;

  return {
    ...camelize(reaction),
    guildId: guildId ?? null,
    member: member && guildId ? toMember(member, guildId) : null,
  };
}
