import { GuildMemberDto, UserDto } from './guild-member.dto';
import { camelize, toAttachment } from './util';

export interface MessageAttachmentDto {
  id: string;
  filename: string;
  size: number;
  url: string;
  proxyUrl: string;
  height: number | null;
  width: number | null;
  contentType: string | null;
  description: string | null;
}

export interface MessageReferenceDto {
  messageId: string | null;
  channelId: string | null;
  guildId: string | null;
  type: number | null;
}

export interface MessageMentionsDto {
  everyone: boolean;
  users: UserDto[];
  roles: string[];
  channels: string[];
}

export interface MessageEmbedDto {
  type?: string;
  title?: string;
  description?: string;
  url?: string;
  timestamp?: string;
  color?: number;
  footer?: { text: string; iconUrl?: string };
  image?: { url: string; width?: number; height?: number };
  thumbnail?: { url: string; width?: number; height?: number };
  video?: { url?: string; width?: number; height?: number };
  provider?: { name?: string; url?: string };
  author?: { name: string; url?: string; iconUrl?: string };
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}

export class GuildMessageDto {
  id: string;
  /** `null` in DMs. */
  guildId: string | null;
  channelId: string;
  content: string;
  authorId: string;
  /** Bot author user payload for non-member contexts (DMs, webhooks). */
  author: UserDto | null;
  /** Guild member payload — only populated for guild messages. */
  member: GuildMemberDto | null;
  attachments: MessageAttachmentDto[];
  embeds: MessageEmbedDto[];
  mentions: MessageMentionsDto;
  reference: MessageReferenceDto | null;
  timestamp: string | null;
  editedTimestamp: string | null;
  webhookId: string | null;
  flags: number;
  pinned: boolean;
  type: number;
  /** Message components with camelCase keys (`customId`, ...). */
  components: unknown[];

  constructor(m: any) {
    this.id = m.id;
    this.guildId = m.guild_id ?? m.guildId ?? null;
    this.channelId = m.channel_id ?? m.channelId;
    this.content = m.content ?? '';
    this.authorId = m.author?.id ?? '';
    this.author = m.author ? new UserDto(m.author) : null;
    this.member = m.member
      ? new GuildMemberDto({
          ...m.member,
          user: m.author,
          guild_id: m.guild_id,
        })
      : null;
    this.attachments = (m.attachments ?? []).map(toAttachment);
    this.embeds = camelize(m.embeds ?? []);
    this.mentions = {
      everyone: !!m.mention_everyone,
      users: (m.mentions ?? []).map((u: any) => new UserDto(u)),
      roles: m.mention_roles ?? [],
      channels: (m.mention_channels ?? []).map((c: any) => c.id),
    };
    this.reference = m.message_reference
      ? {
          messageId: m.message_reference.message_id ?? null,
          channelId: m.message_reference.channel_id ?? null,
          guildId: m.message_reference.guild_id ?? null,
          type: m.message_reference.type ?? null,
        }
      : null;
    this.timestamp = m.timestamp ?? null;
    this.editedTimestamp = m.edited_timestamp ?? null;
    this.webhookId = m.webhook_id ?? null;
    this.flags = m.flags ?? 0;
    this.pinned = !!m.pinned;
    this.type = m.type ?? 0;
    this.components = camelize(m.components ?? []);
  }
}

export interface MessageDeleteDto {
  id: string;
  channelId: string;
  guildId: string | null;
}

export interface MessageDeleteBulkDto {
  guildId: string | null;
  channelId: string;
  ids: string[];
}

export interface MessagePollVoteDto {
  userId: string;
  channelId: string;
  messageId: string;
  guildId: string | null;
  answerId: number;
}
