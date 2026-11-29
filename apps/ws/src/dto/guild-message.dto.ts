import type {
  APIAttachment,
  APIEmbed,
  APIMessage,
  APIMessageReference,
  APIUserWithMember,
  GatewayMessageDeleteBulkDispatchData,
  GatewayMessageDeleteDispatchData,
  GatewayMessagePollVoteDispatchData,
  GatewayMessageEventExtraFields,
} from 'discord-api-types/v10';
import { toMember, type GuildMemberDto } from './guild-member.dto';
import { camelize, type CamelCased } from './util';

export type MessageAttachmentDto = CamelCased<APIAttachment>;
export type MessageEmbedDto = CamelCased<APIEmbed>;
export type MessageReferenceDto = CamelCased<APIMessageReference>;

/** A message from the gateway or REST; the gateway adds `guildId`, `member` and `channelType`. */
export type GuildMessageDto = Omit<CamelCased<APIMessage>, 'mentions'> & {
  /** `null` in DMs, and on messages read over REST (Discord leaves it out there). */
  guildId: string | null;
  /** Same as `author.id`. */
  authorId: string;
  /** The author as a guild member. `null` in DMs, for webhooks and over REST. */
  member: GuildMemberDto | null;
  /** Mentioned users; in guild events each has a partial `member`. */
  mentions: CamelCased<APIUserWithMember>[];
  channelType?: GatewayMessageEventExtraFields['channel_type'];
};

export type MessageDeleteDto = Omit<
  CamelCased<GatewayMessageDeleteDispatchData>,
  'guildId'
> & { guildId: string | null };

export type MessageDeleteBulkDto = Omit<
  CamelCased<GatewayMessageDeleteBulkDispatchData>,
  'guildId'
> & { guildId: string | null };

export type MessagePollVoteDto = Omit<
  CamelCased<GatewayMessagePollVoteDispatchData>,
  'guildId'
> & { guildId: string | null };

export function toMessage(
  message: APIMessage | (APIMessage & GatewayMessageEventExtraFields),
): GuildMessageDto {
  const { member, guild_id: guildId } =
    message as GatewayMessageEventExtraFields & APIMessage;

  return {
    ...(camelize(message) as unknown as GuildMessageDto),
    guildId: guildId ?? null,
    authorId: message.author?.id ?? '',
    member:
      member && guildId ? toMember(member, guildId, message.author) : null,
  };
}
