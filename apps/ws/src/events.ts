import { EventType } from './enum/event-type.enum';
import {
  AutoModerationActionExecutionDto,
  AutoModerationRuleDto,
  EmojiDto,
  EntitlementDto,
  GuildAuditLogEntryDto,
  GuildBanDto,
  GuildChannelDto,
  GuildCreateDto,
  GuildDto,
  GuildMemberDto,
  GuildMembersChunkDto,
  GuildMessageDto,
  GuildRoleDto,
  GuildScheduledEventDto,
  InteractionDto,
  InviteCreateDto,
  MessageReactionDto,
  PresenceUpdateDto,
  StickerDto,
  ThreadDto,
  ThreadMemberDto,
  TypingStartDto,
  UserDto,
  VoiceStateDto,
  type ChannelPinsUpdateDto,
  type GuildDeleteDto,
  type GuildEmojisUpdateDto,
  type GuildMemberRemoveDto,
  type GuildRoleDeleteDto,
  type GuildScheduledEventUserDto,
  type GuildStickersUpdateDto,
  type InviteDeleteDto,
  type MessageDeleteBulkDto,
  type MessageDeleteDto,
  type MessagePollVoteDto,
  type MessageReactionRemoveAllDto,
  type MessageReactionRemoveEmojiDto,
  type RawEventDto,
  type ReadyDto,
  type ThreadDeleteDto,
  type ThreadListSyncDto,
  type ThreadMembersUpdateDto,
  type VoiceServerUpdateDto,
  type WebhooksUpdateDto,
} from './dto';

/** A gateway dispatch as it travels from the gateway to the bot: Discord's `t` and `d`, plus the shard id and count. */
export interface GatewayPacket {
  t: string;
  /** Shard id. */
  s: number;
  /** Total shards, known once that shard is ready. */
  n?: number;
  d: unknown;
}

/** Second argument of every event handler. */
export interface EventMeta {
  /** The shard this event came from. */
  shardId: number;
  /** How many shards the bot runs in total. */
  shardCount: number;
}

export interface EventBatch {
  packets: GatewayPacket[];
}

export interface EventMap {
  messageCreate: GuildMessageDto;
  messageUpdate: GuildMessageDto;
  messageDelete: MessageDeleteDto;
  messageDeleteBulk: MessageDeleteBulkDto;
  messagePollVoteAdd: MessagePollVoteDto;
  messagePollVoteRemove: MessagePollVoteDto;
  messageReactionAdd: MessageReactionDto;
  messageReactionRemove: MessageReactionDto;
  messageReactionRemoveAll: MessageReactionRemoveAllDto;
  messageReactionRemoveEmoji: MessageReactionRemoveEmojiDto;
  guildMemberAdd: GuildMemberDto;
  guildMemberUpdate: GuildMemberDto;
  guildMemberRemove: GuildMemberRemoveDto;
  guildMembersChunk: GuildMembersChunkDto;
  channelCreate: GuildChannelDto;
  channelUpdate: GuildChannelDto;
  channelDelete: GuildChannelDto;
  channelPinsUpdate: ChannelPinsUpdateDto;
  guildCreate: GuildCreateDto;
  guildUpdate: GuildDto;
  guildDelete: GuildDeleteDto;
  guildEmojisUpdate: GuildEmojisUpdateDto;
  guildStickersUpdate: GuildStickersUpdateDto;
  roleCreate: GuildRoleDto;
  roleUpdate: GuildRoleDto;
  roleDelete: GuildRoleDeleteDto;
  voiceStateUpdate: VoiceStateDto;
  voiceServerUpdate: VoiceServerUpdateDto;
  guildBanAdd: GuildBanDto;
  guildBanRemove: GuildBanDto;
  guildAuditLogEntryCreate: GuildAuditLogEntryDto;
  inviteCreate: InviteCreateDto;
  inviteDelete: InviteDeleteDto;
  presenceUpdate: PresenceUpdateDto;
  typingStart: TypingStartDto;
  threadCreate: ThreadDto;
  threadUpdate: ThreadDto;
  threadDelete: ThreadDeleteDto;
  threadListSync: ThreadListSyncDto;
  threadMembersUpdate: ThreadMembersUpdateDto;
  threadMemberUpdate: ThreadMemberDto;
  webhooksUpdate: WebhooksUpdateDto;
  guildScheduledEventCreate: GuildScheduledEventDto;
  guildScheduledEventUpdate: GuildScheduledEventDto;
  guildScheduledEventDelete: GuildScheduledEventDto;
  guildScheduledEventUserAdd: GuildScheduledEventUserDto;
  guildScheduledEventUserRemove: GuildScheduledEventUserDto;
  autoModerationRuleCreate: AutoModerationRuleDto;
  autoModerationRuleUpdate: AutoModerationRuleDto;
  autoModerationRuleDelete: AutoModerationRuleDto;
  autoModerationActionExecution: AutoModerationActionExecutionDto;
  entitlementCreate: EntitlementDto;
  entitlementUpdate: EntitlementDto;
  entitlementDelete: EntitlementDto;
  interactionCreate: InteractionDto;
  ready: ReadyDto;
  resumed: { shardId: number };
  userUpdate: UserDto;
  raw: RawEventDto;
}

export type EventName = keyof EventMap;

type Mapper = (d: any, shardId: number) => unknown;
const member: Mapper = (d) => new GuildMemberDto(d);
const message: Mapper = (d) => new GuildMessageDto(d);
const channel: Mapper = (d) => new GuildChannelDto(d);
const guild: Mapper = (d) => new GuildDto(d);
const role: Mapper = (d) =>
  new GuildRoleDto({ ...d.role, guild_id: d.guild_id });
const reaction: Mapper = (d) => new MessageReactionDto(d);
const ban: Mapper = (d) => new GuildBanDto(d);
const thread: Mapper = (d) => new ThreadDto(d);
const scheduledEvent: Mapper = (d) => new GuildScheduledEventDto(d);
const scheduledEventUser: Mapper = (d): GuildScheduledEventUserDto => ({
  eventId: d.guild_scheduled_event_id,
  userId: d.user_id,
  guildId: d.guild_id,
});
const autoModRule: Mapper = (d) => new AutoModerationRuleDto(d);
const entitlement: Mapper = (d) => new EntitlementDto(d);
const pollVote: Mapper = (d): MessagePollVoteDto => ({
  userId: d.user_id,
  channelId: d.channel_id,
  messageId: d.message_id,
  guildId: d.guild_id ?? null,
  answerId: d.answer_id,
});
const DISPATCH: Record<string, [EventType, Mapper]> = {
  READY: [
    EventType.Ready,
    (d, shardId): ReadyDto => ({
      userId: d.user.id,
      username: d.user.username,
      discriminator: d.user.discriminator,
      applicationId: d.application.id,
      guildIds: (d.guilds ?? []).map((g: { id: string }) => g.id),
      sessionId: d.session_id,
      resumeGatewayUrl: d.resume_gateway_url,
      shardId,
      shardCount: d.shard?.[1] ?? 1,
    }),
  ],
  RESUMED: [EventType.Resumed, (_d, shardId) => ({ shardId })],
  USER_UPDATE: [EventType.UserUpdate, (d) => new UserDto(d)],

  MESSAGE_CREATE: [EventType.MessageCreate, message],
  MESSAGE_UPDATE: [EventType.MessageUpdate, message],
  MESSAGE_DELETE: [
    EventType.MessageDelete,
    (d): MessageDeleteDto => ({
      id: d.id,
      channelId: d.channel_id,
      guildId: d.guild_id ?? null,
    }),
  ],
  MESSAGE_DELETE_BULK: [
    EventType.MessageDeleteBulk,
    (d): MessageDeleteBulkDto => ({
      guildId: d.guild_id ?? null,
      channelId: d.channel_id,
      ids: d.ids,
    }),
  ],
  MESSAGE_POLL_VOTE_ADD: [EventType.MessagePollVoteAdd, pollVote],
  MESSAGE_POLL_VOTE_REMOVE: [EventType.MessagePollVoteRemove, pollVote],
  MESSAGE_REACTION_ADD: [EventType.MessageReactionAdd, reaction],
  MESSAGE_REACTION_REMOVE: [EventType.MessageReactionRemove, reaction],
  MESSAGE_REACTION_REMOVE_ALL: [
    EventType.MessageReactionRemoveAll,
    (d): MessageReactionRemoveAllDto => ({
      guildId: d.guild_id ?? null,
      channelId: d.channel_id,
      messageId: d.message_id,
    }),
  ],
  MESSAGE_REACTION_REMOVE_EMOJI: [
    EventType.MessageReactionRemoveEmoji,
    (d): MessageReactionRemoveEmojiDto => ({
      guildId: d.guild_id ?? null,
      channelId: d.channel_id,
      messageId: d.message_id,
      emoji: {
        id: d.emoji?.id ?? null,
        name: d.emoji?.name ?? null,
        animated: Boolean(d.emoji?.animated),
      },
    }),
  ],

  GUILD_MEMBER_ADD: [EventType.GuildMemberAdd, member],
  GUILD_MEMBER_UPDATE: [EventType.GuildMemberUpdate, member],
  GUILD_MEMBER_REMOVE: [
    EventType.GuildMemberRemove,
    (d): GuildMemberRemoveDto => ({
      guildId: d.guild_id,
      user: new UserDto(d.user),
    }),
  ],
  GUILD_MEMBERS_CHUNK: [
    EventType.GuildMembersChunk,
    (d) => new GuildMembersChunkDto(d),
  ],

  CHANNEL_CREATE: [EventType.ChannelCreate, channel],
  CHANNEL_UPDATE: [EventType.ChannelUpdate, channel],
  CHANNEL_DELETE: [EventType.ChannelDelete, channel],
  CHANNEL_PINS_UPDATE: [
    EventType.ChannelPinsUpdate,
    (d): ChannelPinsUpdateDto => ({
      guildId: d.guild_id ?? null,
      channelId: d.channel_id,
      lastPinTimestamp: d.last_pin_timestamp ?? null,
    }),
  ],

  GUILD_CREATE: [EventType.GuildCreate, (d) => new GuildCreateDto(d)],
  GUILD_UPDATE: [EventType.GuildUpdate, guild],
  GUILD_DELETE: [
    EventType.GuildDelete,
    (d): GuildDeleteDto => ({ id: d.id, unavailable: !!d.unavailable }),
  ],
  GUILD_EMOJIS_UPDATE: [
    EventType.GuildEmojisUpdate,
    (d): GuildEmojisUpdateDto => ({
      guildId: d.guild_id,
      emojis: (d.emojis ?? []).map((e: unknown) => new EmojiDto(e)),
    }),
  ],
  GUILD_STICKERS_UPDATE: [
    EventType.GuildStickersUpdate,
    (d): GuildStickersUpdateDto => ({
      guildId: d.guild_id,
      stickers: (d.stickers ?? []).map((x: unknown) => new StickerDto(x)),
    }),
  ],

  GUILD_ROLE_CREATE: [EventType.RoleCreate, role],
  GUILD_ROLE_UPDATE: [EventType.RoleUpdate, role],
  GUILD_ROLE_DELETE: [
    EventType.RoleDelete,
    (d): GuildRoleDeleteDto => ({ guildId: d.guild_id, roleId: d.role_id }),
  ],

  VOICE_STATE_UPDATE: [EventType.VoiceStateUpdate, (d) => new VoiceStateDto(d)],
  VOICE_SERVER_UPDATE: [
    EventType.VoiceServerUpdate,
    (d): VoiceServerUpdateDto => ({
      guildId: d.guild_id,
      token: d.token,
      endpoint: d.endpoint ?? null,
    }),
  ],

  GUILD_BAN_ADD: [EventType.GuildBanAdd, ban],
  GUILD_BAN_REMOVE: [EventType.GuildBanRemove, ban],
  GUILD_AUDIT_LOG_ENTRY_CREATE: [
    EventType.GuildAuditLogEntryCreate,
    (d) => new GuildAuditLogEntryDto(d),
  ],

  INVITE_CREATE: [EventType.InviteCreate, (d) => new InviteCreateDto(d)],
  INVITE_DELETE: [
    EventType.InviteDelete,
    (d): InviteDeleteDto => ({
      guildId: d.guild_id ?? null,
      channelId: d.channel_id,
      code: d.code,
    }),
  ],

  PRESENCE_UPDATE: [EventType.PresenceUpdate, (d) => new PresenceUpdateDto(d)],
  TYPING_START: [EventType.TypingStart, (d) => new TypingStartDto(d)],

  THREAD_CREATE: [EventType.ThreadCreate, thread],
  THREAD_UPDATE: [EventType.ThreadUpdate, thread],
  THREAD_DELETE: [
    EventType.ThreadDelete,
    (d): ThreadDeleteDto => ({
      id: d.id,
      guildId: d.guild_id,
      parentId: d.parent_id ?? null,
      type: d.type,
    }),
  ],
  THREAD_LIST_SYNC: [
    EventType.ThreadListSync,
    (d): ThreadListSyncDto => ({
      guildId: d.guild_id,
      channelIds: d.channel_ids ?? null,
      threads: (d.threads ?? []).map(
        (t: any) => new ThreadDto({ guild_id: d.guild_id, ...t }),
      ),
      members: (d.members ?? []).map(
        (m: any) => new ThreadMemberDto(m, d.guild_id),
      ),
    }),
  ],
  THREAD_MEMBERS_UPDATE: [
    EventType.ThreadMembersUpdate,
    (d): ThreadMembersUpdateDto => ({
      threadId: d.id,
      guildId: d.guild_id,
      memberCount: d.member_count ?? 0,
      added: (d.added_members ?? []).map(
        (m: any) => new ThreadMemberDto(m, d.guild_id),
      ),
      removedUserIds: d.removed_member_ids ?? [],
    }),
  ],
  THREAD_MEMBER_UPDATE: [
    EventType.ThreadMemberUpdate,
    (d) => new ThreadMemberDto(d),
  ],

  WEBHOOKS_UPDATE: [
    EventType.WebhooksUpdate,
    (d): WebhooksUpdateDto => ({
      guildId: d.guild_id,
      channelId: d.channel_id,
    }),
  ],

  GUILD_SCHEDULED_EVENT_CREATE: [
    EventType.GuildScheduledEventCreate,
    scheduledEvent,
  ],
  GUILD_SCHEDULED_EVENT_UPDATE: [
    EventType.GuildScheduledEventUpdate,
    scheduledEvent,
  ],
  GUILD_SCHEDULED_EVENT_DELETE: [
    EventType.GuildScheduledEventDelete,
    scheduledEvent,
  ],
  GUILD_SCHEDULED_EVENT_USER_ADD: [
    EventType.GuildScheduledEventUserAdd,
    scheduledEventUser,
  ],
  GUILD_SCHEDULED_EVENT_USER_REMOVE: [
    EventType.GuildScheduledEventUserRemove,
    scheduledEventUser,
  ],

  AUTO_MODERATION_RULE_CREATE: [
    EventType.AutoModerationRuleCreate,
    autoModRule,
  ],
  AUTO_MODERATION_RULE_UPDATE: [
    EventType.AutoModerationRuleUpdate,
    autoModRule,
  ],
  AUTO_MODERATION_RULE_DELETE: [
    EventType.AutoModerationRuleDelete,
    autoModRule,
  ],
  AUTO_MODERATION_ACTION_EXECUTION: [
    EventType.AutoModerationActionExecution,
    (d) => new AutoModerationActionExecutionDto(d),
  ],

  ENTITLEMENT_CREATE: [EventType.EntitlementCreate, entitlement],
  ENTITLEMENT_UPDATE: [EventType.EntitlementUpdate, entitlement],
  ENTITLEMENT_DELETE: [EventType.EntitlementDelete, entitlement],

  INTERACTION_CREATE: [
    EventType.InteractionCreate,
    (d) => new InteractionDto(d),
  ],
};

/** Converts a packet to its typed event, or `undefined` for dispatches without a mapping. */
export function toEvent(
  packet: GatewayPacket,
): { type: EventType; data: unknown } | undefined {
  const entry = DISPATCH[packet.t];

  return entry && { type: entry[0], data: entry[1](packet.d, packet.s) };
}

/** Dispatch names (`MESSAGE_CREATE`, ...) that produce the given events. */
export function dispatchNamesFor(events: EventType[]): Set<string> {
  const wanted = new Set(events);

  return new Set(
    Object.keys(DISPATCH).filter((t) => wanted.has(DISPATCH[t][0])),
  );
}
