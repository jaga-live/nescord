import { GuildMemberDto } from './guild-member.dto';

export interface ReactionEmojiDto {
  id: string | null;
  name: string | null;
  animated: boolean;
}

export class MessageReactionDto {
  guildId: string | null;
  channelId: string;
  messageId: string;
  userId: string;
  messageAuthorId: string | null;
  member: GuildMemberDto | null;
  emoji: ReactionEmojiDto;
  burst: boolean;

  constructor(r: any) {
    this.guildId = r.guild_id ?? null;
    this.channelId = r.channel_id;
    this.messageId = r.message_id;
    this.userId = r.user_id;
    this.messageAuthorId = r.message_author_id ?? null;
    this.member = r.member
      ? new GuildMemberDto({ ...r.member, guild_id: r.guild_id })
      : null;
    this.emoji = {
      id: r.emoji?.id ?? null,
      name: r.emoji?.name ?? null,
      animated: !!r.emoji?.animated,
    };
    this.burst = !!r.burst;
  }
}

export interface MessageReactionRemoveAllDto {
  guildId: string | null;
  channelId: string;
  messageId: string;
}

export interface MessageReactionRemoveEmojiDto {
  guildId: string | null;
  channelId: string;
  messageId: string;
  emoji: ReactionEmojiDto;
}
